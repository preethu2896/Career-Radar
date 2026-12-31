import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('.', import.meta.url));
const assets = ['1.woff','2.woff','4.woff','5.woff','logo.png','mStack.webp','mMark.webp','mGlide.webp'];
export default defineConfig({
 root, base:'/f6-job-details/preview/', envDir:root, publicDir:false,
 plugins:[react(),{name:'existing-brand-assets-only',generateBundle(){
  for(const name of assets)this.emitFile({type:'asset',fileName:'hero/'+name,source:readFileSync(new URL('../../public/hero/'+name,import.meta.url))});
 },renderChunk(code){return code.replaceAll('\"/hero/','\"/f6-job-details/preview/hero/');}}],
 define:{'import.meta.env.VITE_SUPABASE_URL':'""','import.meta.env.VITE_SUPABASE_ANON_KEY':'""','import.meta.env.VITE_CLERK_PUBLISHABLE_KEY':'""','import.meta.env.VITE_PUBLIC_CATALOGUE_URL':'""'},
 resolve:{dedupe:['react','react-dom','@clerk/react','@supabase/supabase-js','lucide-react']},
 build:{outDir:process.env.F6_PREVIEW_OUTPUT || 'dist',emptyOutDir:true},
});
