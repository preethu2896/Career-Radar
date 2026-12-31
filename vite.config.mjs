import {defineConfig} from '/workspace/radar-check/node_modules/vite/dist/node/index.js';
import react from '/workspace/radar-check/node_modules/@vitejs/plugin-react/dist/index.js';
export default defineConfig({plugins:[react()],resolve:{dedupe:['react','react-dom','@clerk/react','@supabase/supabase-js','lucide-react']},server:{host:'0.0.0.0',port:5260,strictPort:true,fs:{allow:['/workspace/f5b-review','/workspace/production-landing','/workspace/radar-check/node_modules']}}});
