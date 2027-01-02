import { getDocument } from "pdfjs-dist";
import {
  extractTextFromPage,
  extractResume,
} from "../../src/services/resumeParser";
import { enhance } from "./parse";
import * as worker from "pdfjs-dist/build/pdf.worker.min.mjs";
globalThis.pdfjsWorker = worker;
onmessage = async ({ data: { file, mode } }) => {
  if (!file) return;
  let task, pdf, result;
  try {
    if (mode === "baseline") {
      let a = await extractResume(file);
      result = { status: a.status, facts: a.suggestions };
    } else {
      task = getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
        isEvalSupported: false,
        disableAutoFetch: true,
        disableStream: true,
        disableFontFace: true,
        maxImageSize: 4000000,
        useSystemFonts: false,
      });
      pdf = await task.promise;
      if (pdf.numPages > 20) throw Error("pages");
      let pages = [],
        links = [],
        length = 0,
        count = 0;
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        try {
          const content = await page.getTextContent();
          if (content.items.length > 12000) throw Error("limit");
          const text = extractTextFromPage(content);
          if ((length += text.length) > 80000) throw Error("limit");
          pages.push(text);
          const a = await page.getAnnotations();
          if ((count += a.length) > 100) throw Error("limit");
          for (let item of a)
            if (item.url && item.url.length <= 500)
              links.push({ p, url: item.url });
        } finally {
          page.cleanup();
        }
      }
      result = pages.join("").trim()
        ? { status: "success", ...enhance(pages, links, mode !== "without") }
        : { status: "empty" };
    }
  } catch (e) {
    result = {
      status:
        e.name === "PasswordException"
          ? "locked"
          : ["limit", "pages"].includes(e.message)
            ? e.message
            : "error",
    };
  } finally {
    try {
      await task?.destroy();
    } catch {}
  }
  postMessage(result);
};
