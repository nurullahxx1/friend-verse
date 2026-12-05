const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// A seat write can race across function instances. Confirm membership in
// a separate request; spread contenders out instead of retrying in lockstep.
export async function enterRoom(api, code, active = () => true) {
  const deadline = Date.now() + 90000;
  let claim = true;
  let full=0;
  await wait(Math.random()*1800);
  for (let attempt = 0; active(); attempt++) {
    try {
      if (claim) {
        await api('join', {code});
        claim = false;
        await wait(2600);
      }
      if (!active()) break;
      const first=await api('state',{code});
      await wait(1200);
      if(!active())break;
      const confirmed=await api('state',{code});
      if(first.seat!==confirmed.seat)throw Object.assign(Error(),{reason:'seat'});
      return confirmed;
    } catch (e) {
      if (e.reason === 'seat'||(e.reason==='full'&&++full<=3)) claim = true;
      else if (e.reason !== 'temporary' && !(e.reason === 'missing' && attempt < 2)) throw e;
      if (Date.now() >= deadline) throw Error('Odaya bağlantı kurulamadı.');
      await wait(400 + Math.random() * Math.min(4500, 1000 * (attempt + 1)));
    }
  }
  throw Error('Katılım iptal edildi.');
}
