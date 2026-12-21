"""Run against a fresh local Firestore emulator on 127.0.0.1:8787 only."""
import base64, json, time, urllib.request, urllib.error

project = 'demo-dashboard'
url = 'http://127.0.0.1:8787/v1/projects/' + project + '/databases/(default)/documents/'
def encode(obj):
    return base64.urlsafe_b64encode(json.dumps(obj).encode()).decode().rstrip('=')

def check(user, path, fields=None, expected=200, method=None):
    headers = {'Content-Type':'application/json'}
    if user == 'owner':
        headers['Authorization'] = 'Bearer owner'
    elif user:
        now = int(time.time())
        payload = dict(sub=user, user_id=user, aud=project, iat=now, exp=now+3600,
                       iss='https://securetoken.google.com/'+project,
                       email=user+'@example.org', email_verified=user!='unverified',
                       firebase={'sign_in_provider':'google.com'})
        headers['Authorization'] = 'Bearer '+encode({'alg':'none'})+'.'+encode(payload)+'.'
    data = None if fields is None else json.dumps({'fields':fields}).encode()
    req = urllib.request.Request(url+path, data, headers, method=method or ('GET' if data is None else 'PATCH'))
    try:
        response = urllib.request.urlopen(req)
        code = response.status
    except urllib.error.HTTPError as error:
        response,code=error,error.code
    assert code==expected,(user,path,code,response.read())
    print(user,path,code)

a='players/caroline/'
b='players/carolina/'
member='members/editor@example.org'
request='requests/editor@example.org'
plan='sharedPlans/p1'
role=lambda s: {'role':{'stringValue':s}}
check('owner','admins/admin',{})
check('admin','admins/admin')
check('editor','admins/editor',{},403)
check('editor',a+request,{'uid':{'stringValue':'editor'}})
check('editor',a+member,role('editor'),403)
check('admin',a+member,role('editor'))
check('admin',a+'members/viewer@example.org',role('viewer'))
check('admin',a+'members/unverified@example.org',role('editor'))
check('admin',a+request,method='DELETE')
data={'id':{'stringValue':'p1'},'name':{'stringValue':'Example'},'items':{'arrayValue':{'values':[]}}}
check('editor',a+plan,data)
check('viewer',a+plan)
check('viewer',a+'sharedPlans')
check('viewer',a+plan,data,403)
check('viewer',a+plan,expected=403,method='DELETE')
check('editor',b+plan,data,403)
for user in [None,'pending','unverified']:
    check(user,a+plan,expected=403)
    check(user,a+'rounds',expected=403)
check('viewer',a+'users/viewer',{'visible':{'booleanValue':True}})
check('editor',a+'users/viewer',expected=403)
check('editor',a+'rounds/p1',{'id':data['id'],'course':data['name'],'score':{'integerValue':'73'},'card':data['items']})
check('viewer',a+'rounds/p1')
check('viewer',a+'rounds/p1',expected=403,method='DELETE')
check('admin',a+member,method='DELETE')
check('editor',a+plan,expected=403)
check('editor',a+'rounds/p1',expected=403)
