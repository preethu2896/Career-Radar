import {afterEach,expect,it,vi} from 'vitest';
afterEach(()=>{vi.unstubAllEnvs();vi.resetModules();});
it('keeps the existing Clerk sign-out transport and clears the cached identity',async()=>{
 vi.stubEnv('VITE_AUTH_PROVIDER','clerk');vi.resetModules();
 const auth=await import('../src/services/auth.js');const clerk=await import('../src/services/clerkAuth.js');
 const signOut=vi.fn().mockResolvedValue(undefined);
 clerk.installClerkRuntime({clerk:{loaded:true,user:{id:'controlled-subject'},session:{id:'controlled-session',getToken:async()=>null},signOut},signIn:null,signUp:null} as never);
 auth.setCachedAuthSnapshot({session:{user:{id:'controlled-candidate'}} as never,profile:null});
 await auth.signOut();expect(signOut).toHaveBeenCalledTimes(1);expect(auth.getCachedAuthSnapshot()).toBeNull();
});
