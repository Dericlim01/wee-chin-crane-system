import {isIP} from 'node:net';
import {access} from 'node:fs/promises';
import {join} from 'node:path';
const e=process.env;
try {
  if(!isIP(e.PRIVATE_BIND_IP||'')||['0.0.0.0','::'].includes(e.PRIVATE_BIND_IP))throw Error();
  if(!/^[a-z0-9][a-z0-9.-]+[a-z0-9]$/.test(e.FLEET_HOSTNAME||''))throw Error();
  const port=Number(e.HTTPS_PORT||443);if(!Number.isInteger(port)||port<1||port>65535)throw Error();
  if(e.APP_ORIGIN!==`https://${e.FLEET_HOSTNAME}${port===443?'':':'+port}`)throw Error();
  if(!/^[A-Za-z0-9_-]{24,}$/.test(e.POSTGRES_PASSWORD||'')||e.POSTGRES_PASSWORD.startsWith('REPLACE')||(e.SESSION_SECRET||'').length<32||e.SESSION_SECRET.startsWith('REPLACE'))throw Error();
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(e.DB_VOLUME_NAME||''))throw Error();
  await access(join(e.CERT_DIR,'fullchain.pem'));await access(join(e.CERT_DIR,'privkey.pem'));
  console.log('Deployment inputs validated. Certificate trust, expiry, private routing and firewall verification are still required.');
}catch {console.error('Deployment inputs invalid: check explicit bind IP, matching HTTPS origin/hostname/port, random secrets, volume name and certificate files.');process.exitCode=1;}
