import assert from "node:assert/strict";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const root = process.cwd();
await mkdir("qa-artifacts", { recursive: true });
const server = await createServer({
  root,
  configFile: false,
  plugins: [
    react(),
    {
      name: "retired-feature-fixtures",
      enforce: "pre",
      resolveId(id) {
        if (id === "virtual:retire-qa") return "\0entry";
        if (id.endsWith("/auth.js")) return "\0auth";
        if (id.endsWith("/ClerkRoot.js")) return "\0clerk";
        if (id.endsWith("/AuthFlows.js")) return "\0authflows";
        if (id.endsWith("/publicCatalogueClient.js")) return "\0catalogue";
        if (id.endsWith("/linkAccess.js")) return "\0links";
      },
      load(id) {
        if (id === "\0auth")
          return `const snap=()=>({session:{user:{id:'fixture-user',email:'fixture@example.invalid'}},profile:{id:'fixture-user',first_name:'Fixture',target_roles:[],preferred_cities:[],work_preferences:[],skills:[],onboarding_complete:true}});export const getCachedAuthSnapshot=snap,getAuthSnapshot=async()=>snap(),getSession=async()=>snap().session;export const isCurrentAuthSnapshot=()=>true,subscribeToAuthChanges=()=>()=>{},signOut=async()=>{};export class StaleAuthSnapshotError extends Error{};export const supabase={from(table){window.__qa.privateTables.push(table);throw Error('Unexpected private table read: '+table)}};`;
        if (id === "\0clerk")
          return `export const useAuthReady=()=>true;export const AuthReady=({children})=>children;`;
        if (id === "\0authflows")
          return `export const AuthRoute=()=>null,AuthCallbackRoute=()=>null,ForgotPasswordRoute=()=>null,ResetPasswordRoute=()=>null;`;
        if (id === "\0links")
          return `export async function requestLinkAccess(userId,kind){return {unlocked:true,remaining:3,urls:[{url:'https://employer.invalid/apply',label:kind==='job'?'Apply':'Careers'}]}}`;
        if (id === "\0catalogue")
          return `export const catalogueEnabled=true,catalogueUrl='/fixture';export async function catalogueRequest(action,args){window.__qa.actions.push(action);const q=window.__qa;if(action==='job')return {job:q.job};if(action==='company')return {company:q.company};if(action==='company_facets')return {total:1,added:0,industries:['Software'],locations:['Bengaluru']};if(action==='companies')return {rows:[q.company],total:1};if(action==='jobs')return {rows:[q.job],total:1,postedCounts:{}};if(action==='facets')return {total:1,companies:[['Fixture Company',1]],featured:[],locations:['Bengaluru']};return {rows:[],total:0};}export const catalogueFacets=()=>catalogueRequest('facets'),catalogueJobs=()=>catalogueRequest('jobs'),catalogueCompany=()=>catalogueRequest('company');`;
        if (id === "\0entry")
          return `import React from'react';import{createRoot}from'react-dom/client';import App from'/src/ui/App.tsx';import'/src/ui/app.css';import'/src/ui/productTypography.css';const now=new Date().toISOString();window.__qa={privateTables:[],actions:[],job:{id:'fixture-job',company_id:'fixture-company',company_name:'Fixture Company',company_slug:'fixture-company',role_slug:'frontend-engineer',company_profile_path:'/companies/india/karnataka/bengaluru/fixture-company',title:'Frontend Engineer',location:'Bengaluru, India',work_mode:'Onsite',skills:['React'],description:'Responsibilities\\nBuild accessible interfaces.',source_kind:'OFFICIAL',source_url:'https://employer.invalid/careers',has_verified_source:true,application_url:null,status:'OPEN',feed_board_id:'fixture-board',first_seen_at:now,last_checked_at:now,published_at:now},company:{id:'fixture-company',name:'Fixture Company',identityKey:'fixture',website:'https://employer.invalid',country:'India',city:'Bengaluru',description:'Software company.',industry:'Software',careerUrls:[],verificationStatuses:[],cityAssociations:[],sourceRows:[],roles:[],openingCounts:[],identityReviewStatuses:[],profilePath:'/companies/india/karnataka/bengaluru/fixture-company'}};createRoot(document.getElementById('root')).render(React.createElement(App));`;
      },
      configureServer(s) {
        s.middlewares.use(async (req, res, next) => {
          const pathname = new URL(req.url ?? "/", "http://fixture").pathname;
          if (
            ![
              "/",
              "/jobs",
              "/companies",
              "/tracker",
              "/applications",
              "/dashboard",
              "/__retire",
            ].includes(pathname) &&
            !pathname.startsWith("/jobs/") &&
            !pathname.startsWith("/companies/")
          )
            return next();
          res.setHeader("content-type", "text/html");
          res.end(
            await s.transformIndexHtml(
              "/__retire",
              '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@id/__x00__entry"></script></body></html>',
            ),
          );
        });
      },
    },
  ],
  server: {
    host: "127.0.0.1",
    port: 5199,
    strictPort: true,
    fs: { deny: [".env", ".env.*", "**/.git/**", "**/*.sqlite"] },
  },
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const width of [1440, 768, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 950 } });
    const page = await ctx.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(60000);
    await page.route(/^https:\/\//, (r) => r.abort());
    for (const route of [
      "/jobs",
      "/jobs/fixture-company/frontend-engineer",
      "/companies?saved=1",
      "/companies/india/karnataka/bengaluru/fixture-company",
      "/tracker",
      "/applications",
      "/dashboard",
    ]) {
      await page.goto("http://127.0.0.1:5199" + route, {
        waitUntil: "domcontentloaded",
      });
      if (["/tracker", "/applications", "/dashboard"].includes(route))
        await page.waitForURL("**/jobs");
      if (new URL(page.url()).pathname === "/jobs") {
        await page
          .getByRole("heading", { name: "Latest roles", exact: true })
          .waitFor();
        await page.locator(".sf-board-job").first().waitFor();
      } else if (route.startsWith("/jobs/"))
        await page
          .getByRole("heading", {
            name: "Frontend Engineer",
            exact: true,
            level: 1,
          })
          .waitFor();
      else if (route.startsWith("/companies/"))
        await page
          .getByRole("heading", {
            name: "Fixture Company",
            exact: true,
            level: 1,
          })
          .waitFor();
      else {
        await page
          .getByRole("heading", { name: "Explore companies", exact: true })
          .waitFor();
        await page.locator(".sf-company-board-card").first().waitFor();
        assert.equal(new URL(page.url()).searchParams.has("saved"), false);
      }
      assert.equal(
        await page
          .locator(
            'a[href*="/tracker"],a[href*="/dashboard"],a[href*="/applications"]',
          )
          .count(),
        0,
      );
      assert.equal(
        await page
          .getByRole("button", {
            name: /^(Save .+|Saved|Tracker|Watchlist|Mark applied|Yes, mark applied)$/i,
          })
          .count(),
        0,
      );
      assert.equal(
        await page.getByText("Saved companies only", { exact: true }).count(),
        0,
      );
      assert.deepEqual(
        await page.evaluate(() => window.__qa.privateTables),
        [],
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      if (route === "/jobs") {
        await page.locator(".sf-account-menu summary").click();
        assert.equal(
          await page.locator('.sf-account-menu a[href="/profile"]').count(),
          1,
        );
        await page.locator(".sf-account-menu summary").click();
        await page.screenshot({
          path: `qa-artifacts/no-save-jobs-${width}.png`,
          fullPage: true,
        });
      }
      if (route.startsWith("/jobs/")) {
        await page
          .getByRole("link", { name: "Apply on company site" })
          .waitFor();
        assert.equal(
          await page
            .getByRole("link", { name: "Apply on company site" })
            .getAttribute("href"),
          "https://employer.invalid/apply",
        );
        await page.screenshot({
          path: `qa-artifacts/no-save-job-detail-${width}.png`,
          fullPage: true,
        });
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        width,
        routes: 7,
        noSaveOrTracker: true,
        privateFeatureReads: 0,
        applyLinkPreserved: true,
        errors,
        notice:
          "Isolated app fixtures, no real accounts, jobs, employer applications or Turso reads.",
      }),
    );
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
}
