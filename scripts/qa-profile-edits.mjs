import assert from "node:assert/strict";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "@playwright/test";
const root = process.cwd();
const server = await createServer({
  root,
  configFile: false,
  plugins: [
    react(),
    {
      name: "onboarding-resume-fixtures",
      enforce: "pre",
      resolveId(id, importer) {
        if (id === "virtual:onboard-qa") return "\0qa";
        if (importer?.endsWith("/ProfileSettings.tsx")) {
          if (id.endsWith("/auth.js")) return "\0auth";
          if (id.endsWith("/AuthFlows.js")) return "\0authflow";
          if (id.endsWith("/resumeStorage.js")) return "\0resume";
          if (id.endsWith("/accountSettings.js")) return "\0account";
        }
      },
      load(id) {
        if (id === "\0auth")
          return `export const friendlyAuthError=e=>e.message;export const getCachedAuthSnapshot=()=>({session:{user:{email:'fixture@example.invalid'}}});export const getProfile=async()=>window.__qa.profile;export async function saveProfile(p){if(p.onboarding_complete&&!window.__qa.profile.onboarding_complete&&!window.__qa.record)throw Error('Upload required');window.__qa.saved=p;return p;}`;
        if (id === "\0account")
          return `export async function loadAccountSettings(){return {membership:{paid:false,remaining:3}}}`;
        if (id === "\0authflow")
          return `export function useProtectedAuth(){return {loading:false,error:null,userId:'fixture-user',profile:window.__qa.profile}}`;
        if (id === "\0resume")
          return `export async function getSavedResume(){if(window.__qa.loadFail)throw Error('Storage unavailable');return window.__qa.record} export async function saveResume(id,file,consent){if(!consent)throw Error('Consent required');if(file.size>5242880)throw Error('Choose a PDF resume no larger than 5 MB.');if(new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-')throw Error('This file is not a valid PDF resume.');await new Promise(r=>setTimeout(r,400));if(window.__qa.uploadFail)throw Error('Upload failed. Please retry.');return window.__qa.record={user_id:id,storage_path:id+'/fixture.pdf',file_name:file.name,file_size:file.size}};export async function removeSavedResume(){window.__qa.record=null} export async function downloadSavedResume(){}`;
        if (id === "\0qa")
          return `import React from 'react';import{createRoot}from'react-dom/client';import{ProfileSettingsRoute}from'/src/ui/ProfileSettings.tsx';import'/src/ui/app.css';window.__qa={profile:{id:'fixture-user',first_name:'Fixture',last_name:'Candidate',target_roles:[],preferred_cities:[],work_preferences:[],onboarding_complete:new URLSearchParams(location.search).has('complete')},record:null,navigations:[],loadFail:new URLSearchParams(location.search).has('loadFail')};createRoot(document.getElementById('root')).render(React.createElement(ProfileSettingsRoute,{welcome:!new URLSearchParams(location.search).has('profile'),navigate:path=>window.__qa.navigations.push(path)}));`;
      },
      configureServer(s) {
        s.middlewares.use("/__onboard_qa", async (req, res) => {
          res.setHeader("content-type", "text/html");
          res.end(
            await s.transformIndexHtml(
              "/__onboard_qa",
              '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@id/__x00__qa"></script></body></html>',
            ),
          );
        });
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    port: 5198,
    strictPort: true,
    fs: { deny: [".env", ".env.*", "**/.git/**", "**/*.sqlite"] },
  },
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [1440, 390]) {
    for (const complete of [false, true]) {
      const ctx = await browser.newContext({
          viewport: { width, height: 950 },
        }),
        page = await ctx.newPage(),
        errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route(/^https:\/\//, (r) => r.abort());
      await page.goto(
        "http://127.0.0.1:5198/__onboard_qa?profile=1" +
          (complete ? "&complete=1" : ""),
        { waitUntil: "domcontentloaded" },
      );
      await page
        .getByRole("heading", { name: "Your profile.", exact: true })
        .waitFor();
      await page
        .getByLabel("First name (optional)", { exact: true })
        .fill("Updated Name");
      await page
        .getByRole("button", { name: "Save profile", exact: true })
        .click();
      await page.getByText("Profile saved.", { exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => window.__qa.saved.first_name),
        "Updated Name",
      );
      assert.equal(
        await page.evaluate(() => window.__qa.saved.onboarding_complete),
        complete,
      );
      assert.equal(await page.evaluate(() => window.__qa.record), null);
      assert.deepEqual(await page.evaluate(() => window.__qa.navigations), []);
      assert.deepEqual(errors, []);
      console.log(
        JSON.stringify({
          width,
          initialOnboardingComplete: complete,
          profileSavedWithoutResume: true,
          onboardingPreserved: true,
          errors,
          notice: "Isolated profile fixture; no real account data changed.",
        }),
      );
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
