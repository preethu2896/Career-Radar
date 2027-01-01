"""Read only the observed public Clerk environment; retain no keys/tokens/headers."""
from pathlib import Path
from urllib.request import urlopen
import json
out=Path('/workspace/shared/F0/f9-auth');audit=json.loads((out/'current-auth-audit.json').read_text())[0]
host=next(v.split('/')[0] for v in audit['requests'] if '.clerk.accounts.dev/' in v)
assert host.endswith('.clerk.accounts.dev')
response=urlopen('https://'+host+'/v1/environment',timeout=20);raw=json.load(response);u=raw.get('response',raw)['user_settings'];social=u.get('social',{})
safe={'http':response.status,'google':social.get('oauth_google',{}).get('enabled'),'enabledSocialProviders':[k for k,v in social.items() if isinstance(v,dict) and v.get('enabled')],'password':{k:v for k,v in u.get('password_settings',{}).items() if isinstance(v,(bool,int))},'attributes':{k:{x:y for x,y in v.items() if x in ['enabled','required','used_for_first_factor','first_factors','second_factors','verifications','verify_at_sign_up']} for k,v in u.get('attributes',{}).items() if isinstance(v,dict)}}
out.joinpath('provider-metadata.json').write_text(json.dumps(safe,indent=2));print('Read-only public provider metadata saved; no credentials or provider writes.')
