import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {testTarget,immutableImage,productionConfiguration,schemaLedger,testStatistics,EnvironmentError,environmentMessage} from '../scripts/environment-rules.mjs';
const id='a'.repeat(32),password='private-do-not-print';
const valid={INTEGRATION_RUN_ID:id,TEST_SYSTEM_IDENTIFIER:'1234567890123456789',TEST_DATABASE_URL:'postgres://fleet_integration_'+id+':'+password+'@db:5432/fleet_integration_'+id+'_test'};
test('test destination binds run ID, user, database, private service and cluster attestation',()=>{
  assert.equal(testTarget(valid).id,id);
  for(const change of [{INTEGRATION_RUN_ID:''},{TEST_SYSTEM_IDENTIFIER:''},{TEST_DATABASE_URL:'postgres://fleet:secret@127.0.0.1:5432/fleet_test'},{TEST_DATABASE_URL:valid.TEST_DATABASE_URL.replace('@db:','@company:')},{TEST_DATABASE_URL:valid.TEST_DATABASE_URL+'?sslmode=disable'},{DATABASE_URL:'postgres://unrelated'}])assert.throws(()=>testTarget({...valid,...change}));
});
test('application tests require disposable authorization before connecting',()=>{
  for(const args of [[],['--production'],['--disposable','extra']])assert.throws(()=>testTarget(valid,args));
});
test('immutable image references accept content IDs/digests and reject mutable tags',()=>{
  for(const image of ['sha256:'+'a'.repeat(64),'registry.example/fleet-api@sha256:'+'b'.repeat(64)])assert(immutableImage(image));
  for(const image of ['postgres:17','fleet-api:latest','fleet-api:release-123','','sha256:short'])assert(!immutableImage(image));
});
function run(file,args=[],extra={}){const env={...process.env};for(const key of Object.keys(env))if(/^(COMPOSE_|PG|BACKUP_|PRODUCTION_)/.test(key)||['DATABASE_URL','TEST_DATABASE_URL','TEST_SYSTEM_IDENTIFIER','INTEGRATION_RUN_ID','DB_VOLUME_NAME','DOCKER_DEFAULT_PLATFORM'].includes(key))delete env[key];return spawnSync(process.execPath,['scripts/'+file,...args],{encoding:'utf8',env:{...env,...extra}});}
test('integration runner rejects missing authorization and externally supplied targets without resource creation',()=>{
  for(const args of [[],['--production'],['--disposable','company']]){const r=run('test-integration.mjs',args);assert.notEqual(r.status,0);assert(!r.stdout.includes('PASS:'));}
});
test('integration runner rejects inherited database/Compose settings without echoing values',()=>{
  for(const key of ['DATABASE_URL','TEST_DATABASE_URL','DB_VOLUME_NAME','COMPOSE_FILE','PGPASSWORD']){const r=run('test-integration.mjs',['--disposable'],{[key]:password});assert.notEqual(r.status,0);assert(!(r.stdout+r.stderr).includes(password));}
});
test('raw npm application runner refuses unproven destinations without disclosing URL/password',()=>{
  const r=run('test-application.mjs',['--disposable'],{TEST_DATABASE_URL:'postgres://fleet:'+password+'@localhost/fleet_test'});assert.notEqual(r.status,0);assert(!(r.stdout+r.stderr).includes(password));
});
test('production preflight rejects ambiguous file selection without exposing inputs',()=>{
  const r=run('production-check.mjs',[],{POSTGRES_PASSWORD:password,SESSION_SECRET:password});assert.notEqual(r.status,0);assert(!(r.stdout+r.stderr).includes(password));
});
test('production configuration refuses dev services/builds/ports and mutable releases',()=>{
  const e={BACKUP_COMPOSE_PROJECT:'fleet',RELEASE_REVISION:'a'.repeat(40),PRODUCTION_PLATFORM:'linux/arm64'};
  for(const c of [{name:'fleet-development',services:{}},{name:'fleet',services:{db:{},api:{},web:{},migrate:{},dev:{}}},{name:'fleet',services:Object.fromEntries(['api','db','migrate','web'].map(k=>[k,{image:'postgres:17',build:{context:'.'}}]))}])assert.throws(()=>productionConfiguration(c,e));
});

test('valid merged production model passes; build, source, command, port and storage contamination fail',()=>{
  const api='sha256:'+'a'.repeat(64),web='sha256:'+'b'.repeat(64),pg='sha256:'+'c'.repeat(64);
  const e={BACKUP_COMPOSE_PROJECT:'fleet',RELEASE_REVISION:'a'.repeat(40),PRODUCTION_PLATFORM:'linux/arm64',PRODUCTION_API_IMAGE:api,PRODUCTION_WEB_IMAGE:web,PRODUCTION_POSTGRES_IMAGE:pg,PRIVATE_BIND_IP:'127.0.0.1',HTTPS_PORT:'9443',CERT_DIR:'/private/certs',DB_VOLUME_NAME:'fleet_production_db',POSTGRES_PASSWORD:'private-fixture',SESSION_SECRET:'private-session-fixture',APP_ORIGIN:'https://fleet.test:9443'};
  const common={image:api,platform:e.PRODUCTION_PLATFORM,pull_policy:'never',read_only:true,cap_drop:['ALL'],security_opt:['no-new-privileges:true'],logging:{options:{'max-size':'10m','max-file':'3'}},restart:'unless-stopped',healthcheck:{test:['CMD','true']}};
  const environment={NODE_ENV:'production',APP_ORIGIN:e.APP_ORIGIN,SESSION_SECRET:e.SESSION_SECRET,DATABASE_URL:'postgres://fleet:private-fixture@db:5432/fleet'};
  const c={name:'fleet',networks:{default:{name:'fleet_default'}},services:{db:{...common,image:pg,environment:{POSTGRES_DB:'fleet',POSTGRES_USER:'fleet',POSTGRES_PASSWORD:e.POSTGRES_PASSWORD},volumes:[{type:'volume',source:'fleet_db',target:'/var/lib/postgresql/data'}]},api:{...common,environment,depends_on:{migrate:{condition:'service_completed_successfully'}}},migrate:{...common,environment,command:['node','dist/server/migrate.js'],depends_on:{db:{condition:'service_healthy'}}},web:{...common,image:web,ports:[{host_ip:'127.0.0.1',target:8443,published:'9443'}],volumes:[{type:'bind',source:e.CERT_DIR,target:'/etc/nginx/certs',read_only:true}],depends_on:{api:{condition:'service_healthy'}}}},volumes:{fleet_db:{name:e.DB_VOLUME_NAME,external:true}}};
  assert.equal(productionConfiguration(c,e),c);
  for(const mutate of [x=>{x.services.db.environment.POSTGRES_PASSWORD='different';},x=>{x.services.api.environment.SESSION_SECRET='different';},x=>{x.services.api.ports=[{published:'3000'}];},x=>{x.services.web.ports[0].host_ip='0.0.0.0';},x=>{x.services.api.build={context:'.'};},x=>{x.services.api.volumes=[{type:'bind',target:'/app'}];},x=>{x.services.api.command=['npm','run','dev'];},x=>{x.volumes.fleet_db.name='empty-replacement';},x=>{x.volumes.fleet_db.external=false;},x=>{x.services.api.environment={...environment,NODE_ENV:'development'};}]){const changed=structuredClone(c);mutate(changed);assert.throws(()=>productionConfiguration(changed,e));}
});

test('schema gate permits known/pending migrations and rejects an ahead-of-image rollback',()=>{
  schemaLedger([],['001.sql','002.sql']);schemaLedger(['001.sql'],['001.sql','002.sql']);schemaLedger(['001.sql','002.sql'],['001.sql','002.sql']);
  assert.throws(()=>schemaLedger(['001.sql','002.sql'],['001.sql']));assert.throws(()=>schemaLedger(['foreign.sql'],['001.sql']));
});

test('test orchestration refuses empty, partial, failed or skipped summaries',()=>{
  assert.deepEqual(testStatistics('# tests 2\n# pass 2\n# fail 0\n# skipped 0\n'),['tests: 2','pass: 2','fail: 0','skipped: 0']);
  for(const text of ['', '# tests 0\n# pass 0\n# fail 0\n# skipped 0\n','# tests 2\n# pass 1\n# fail 1\n# skipped 0\n','# tests 2\n# pass 1\n# fail 0\n# skipped 1\n','# tests 2\n# pass 2\n'])assert.throws(()=>testStatistics(text));
});

test('native parser errors cannot echo secret-bearing configuration snippets',()=>{
  const message=environmentMessage(new SyntaxError('invalid input containing private-password-and-session'));
  assert(!message.includes('private-password'));assert.equal(environmentMessage(new EnvironmentError('Known fixed policy message.')),'Known fixed policy message.');
});
