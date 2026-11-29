// ทดสอบกฎทางธุรกิจของ CertificateRegistry บน Remix VM (ethers v5 ใน Remix)
(async () => {
  const result = await remix.call('solidity', 'getCompilationResult');
  const art = result.data.contracts['contracts/CertificateRegistry.sol'].CertificateRegistry;
  const provider = new ethers.providers.Web3Provider(web3Provider);
  const accounts = await provider.listAccounts();
  const admin = provider.getSigner(0);
  const other = provider.getSigner(1);
  const student = accounts[2];
  const c = await (await new ethers.ContractFactory(art.abi, art.evm.bytecode.object, admin).deploy()).deployed();
  let pass = 0, fail = 0;
  const check = (name, ok) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name); };
  const reverts = async (name, call) => {
    try { await call(); check(name, false); } catch (e) { check(name, true); }
  };
  const hash = ethers.utils.id('cert');

  await reverts('non-admin cannot create course', () => c.connect(other).callStatic.createCourse('AI101', 'AI', 'd'));
  await (await c.createCourse('AI101', 'AI', 'd')).wait();
  await reverts('duplicate course rejected', () => c.callStatic.createCourse('AI101', 'AI', 'd'));
  await reverts('unauthorized cannot issue', () => c.connect(other).callStatic.issueCertificate('C1', 'AI101', student, hash));
  await reverts('unknown course rejected', () => c.callStatic.issueCertificate('C1', 'NOPE', student, hash));
  await (await c.setIssuer(accounts[1], true)).wait();
  await (await c.connect(other).issueCertificate('C1', 'AI101', student, hash)).wait();
  let cert = await c.getCertificate('C1');
  check('issuer can issue, data stored', cert.certHash === hash && cert.recipient === student && cert.issuedAt.gt(0));
  await reverts('duplicate certificate id rejected', () => c.callStatic.issueCertificate('C1', 'AI101', student, hash));
  const owned = await c.getCertificatesOf(student);
  check('dashboard list', owned.length === 1 && owned[0] === 'C1');
  await (await c.setIssuer(accounts[1], false)).wait();
  await reverts('removed issuer cannot revoke', () => c.connect(other).callStatic.revokeCertificate('C1', 'x'));
  await (await c.revokeCertificate('C1', 'issued by mistake')).wait();
  cert = await c.getCertificate('C1');
  check('revoked, history kept', cert.revokedAt.gt(0) && cert.issuedAt.gt(0) && cert.certHash === hash);
  await reverts('cannot revoke twice', () => c.callStatic.revokeCertificate('C1', 'x'));
  check('unknown id is empty', (await c.getCertificate('NONE')).issuedAt.eq(0));
  check('course list', (await c.getCourseCodes()).length === 1);
  console.log('TESTDONE pass=' + pass + ' fail=' + fail);
})().catch((e) => console.log('TESTERROR ' + e.message));
