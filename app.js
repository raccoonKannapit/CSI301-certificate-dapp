const ABI = [
  "function admin() view returns (address)",
  "function issuers(address) view returns (bool)",
  "function setIssuer(address account, bool allowed)",
  "function createCourse(string code, string name, string details)",
  "function issueCertificate(string certId, string courseCode, address recipient, bytes32 certHash)",
  "function revokeCertificate(string certId, string reason)",
  "function getCertificate(string certId) view returns (tuple(string certId, string courseCode, address recipient, bytes32 certHash, address issuer, uint256 issuedAt, uint256 revokedAt, string revokeReason))",
  "function getCertificatesOf(address recipient) view returns (string[])",
  "function getCourse(string code) view returns (tuple(string code, string name, string details, uint256 createdAt))",
  "function getCourseCodes() view returns (string[])"
];

const $ = (id) => document.getElementById(id);
const chainHex = "0x" + CONFIG.chainId.toString(16);

let wallet;         // EIP-1193 provider ของ MetaMask
let account;        // address ที่เชื่อมต่อ
let writeContract;  // ใช้ส่ง transaction
let reader_;        // contract สำหรับอ่านอย่างเดียว
let currentFile;    // ข้อมูลใบรับรองที่แสดงอยู่

function readContract() {
  if (!reader_) {
    if (!ethers.isAddress(CONFIG.contractAddress)) throw new Error("ยังไม่ได้ตั้งค่า Contract Address ใน config.js");
    const provider = new ethers.JsonRpcProvider(CONFIG.rpcUrl, CONFIG.chainId, { staticNetwork: true });
    reader_ = new ethers.Contract(CONFIG.contractAddress, ABI, provider);
  }
  return reader_;
}

/* ---------- ตัวช่วยแสดงผล (ใช้ textContent เท่านั้น ป้องกันการแทรกโค้ด) ---------- */
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showStatus(message, isError = false) {
  $("status").textContent = message;
  $("status").className = "no-print" + (isError ? " error" : "");
}

const REASONS = {
  "Only admin": "เฉพาะผู้ดูแลระบบเท่านั้น",
  "Not authorized": "บัญชีนี้ไม่ได้รับสิทธิ์ออกหรือเพิกถอนใบรับรอง",
  "Course already exists": "มีรหัสหลักสูตรนี้แล้ว",
  "Course not found": "ไม่พบหลักสูตร",
  "Certificate ID already used": "รหัสใบรับรองนี้ถูกใช้แล้ว",
  "Certificate not found": "ไม่พบใบรับรอง",
  "Already revoked": "ใบรับรองนี้ถูกเพิกถอนแล้ว"
};

function errorText(error) {
  if (error.code === "ACTION_REJECTED" || error.code === 4001) return "ยกเลิกรายการแล้ว";
  return REASONS[error.reason] || error.reason || error.shortMessage || error.message;
}

async function run(button, action) {
  if (button) button.disabled = true;
  try {
    await action();
  } catch (error) {
    showStatus(errorText(error), true);
  } finally {
    if (button) button.disabled = false;
  }
}

const formatDate = (seconds) => new Date(Number(seconds) * 1000).toLocaleString("th-TH");
const normalizeId = (value) => value.trim().toUpperCase();

/* ---------- Wallet ---------- */
const announced = [];
window.addEventListener("eip6963:announceProvider", (e) => announced.push(e.detail));
window.dispatchEvent(new Event("eip6963:requestProvider"));

function findMetaMask() {
  const found = announced.find((d) => d.info.rdns === "io.metamask");
  if (found) return found.provider;
  return window.ethereum && window.ethereum.isMetaMask ? window.ethereum : null;
}

async function ensureSepolia() {
  if ((await wallet.request({ method: "eth_chainId" })) !== chainHex) {
    await wallet.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chainHex }] });
  }
}

async function connect() {
  if (!wallet) {
    const found = findMetaMask();
    if (!found) throw new Error("ไม่พบ MetaMask กรุณาติดตั้งและเปิดใช้งานก่อน");
    wallet = found;
    wallet.on("accountsChanged", () => window.location.reload());
    wallet.on("chainChanged", () => window.location.reload());
  }
  await wallet.request({ method: "eth_requestAccounts" });
  await ensureSepolia();
  const signer = await new ethers.BrowserProvider(wallet).getSigner();
  account = await signer.getAddress();
  writeContract = new ethers.Contract(readContract().target, ABI, signer);
  reader_ = writeContract; // อ่านผ่าน node เดียวกับที่ส่ง transaction ข้อมูลจึงไม่ล้าหลัง

  const [admin, isIssuer] = await Promise.all([readContract().admin(), readContract().issuers(account)]);
  $("account").textContent = account;
  $("role").textContent = admin === account ? "ผู้ดูแลระบบ" : isIssuer ? "ผู้ออกใบรับรอง" : "ผู้ใช้ทั่วไป";
  showStatus("เชื่อมต่อ MetaMask และ Smart Contract แล้ว");
}

// ตรวจด้วย staticCall ก่อน เพื่อแจ้งข้อผิดพลาดโดยไม่เสีย gas
async function send(method, args) {
  if (!writeContract) await connect();
  await ensureSepolia();
  await writeContract[method].staticCall(...args);
  showStatus("รอยืนยันใน MetaMask...");
  const tx = await writeContract[method](...args);
  showStatus("กำลังรอ transaction เข้าบล็อก...");
  await tx.wait();
}

/* ---------- Hash ของใบรับรอง ---------- */
// salt แบบสุ่มทำให้เดาชื่อผู้รับจาก hash บนเชนไม่ได้
function certificateHash(file) {
  const fields = [
    "SkillTrust-v1",
    String(file.chainId),
    String(file.contract).toLowerCase(),
    file.certId,
    file.courseCode,
    file.courseName,
    file.recipientName,
    String(file.recipientWallet).toLowerCase(),
    file.salt
  ];
  return ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(fields)));
}

function newCertId() {
  const random = ethers.hexlify(ethers.randomBytes(4)).slice(2).toUpperCase();
  return `ST-${new Date().getFullYear()}-${random}`;
}

function showCertificate(file, issuedAt) {
  currentFile = file;
  $("paperName").textContent = file.recipientName;
  $("paperCourse").textContent = `${file.courseName} (${file.courseCode})`;
  $("paperDate").textContent = "วันที่ออก: " + formatDate(issuedAt);
  $("paperId").textContent = file.certId;
  $("qr").replaceChildren();
  const url = `${location.origin}${location.pathname}?id=${encodeURIComponent(file.certId)}`;
  new QRCode($("qr"), { text: url, width: 140, height: 140 });
  $("certificate").hidden = false;
}

/* ---------- 4. ตรวจสอบ ---------- */
async function readFileInput() {
  const chosen = $("verifyFile").files[0];
  const text = chosen ? await chosen.text() : $("verifyText").value.trim();
  if (!text) return null;
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== "object") throw new Error();
    return data;
  } catch {
    throw new Error("ไฟล์ใบรับรองไม่ใช่ JSON ที่ถูกต้อง");
  }
}

function resultCard(kind, title, rows) {
  const card = el("div", undefined, "card result " + kind);
  card.append(el("h3", title));
  const list = el("dl");
  rows.forEach(([key, value]) => list.append(el("dt", key), el("dd", value)));
  card.append(list);
  return card;
}

async function verify() {
  const box = $("verifyResult");
  box.replaceChildren();
  $("certificate").hidden = true;
  const id = normalizeId($("verifyId").value);
  const file = await readFileInput();
  showStatus("กำลังอ่านข้อมูลจาก Blockchain...");

  const cert = await readContract().getCertificate(id);
  if (cert.issuedAt === 0n) {
    box.append(resultCard("bad", "ไม่พบใบรับรองนี้ในระบบ", [["รหัส", id]]));
    showStatus("");
    return;
  }
  const course = await readContract().getCourse(cert.courseCode);
  const revoked = cert.revokedAt !== 0n;

  let matches = null;
  if (file) {
    matches =
      file.certId === cert.certId &&
      file.courseCode === cert.courseCode &&
      String(file.recipientWallet).toLowerCase() === cert.recipient.toLowerCase() &&
      certificateHash(file) === cert.certHash;
  }

  let kind = "ok";
  let title = "ใบรับรองแท้และยังมีผลใช้งาน";
  if (matches === false) {
    kind = "bad";
    title = "ไฟล์ไม่ตรงกับหลักฐานบน Blockchain (ถูกแก้ไขหรือเป็นของปลอม)";
  } else if (revoked) {
    kind = "bad";
    title = "ใบรับรองถูกเพิกถอนแล้ว";
  } else if (matches === null) {
    kind = "warn";
    title = "พบรหัสนี้และยังมีผลใช้งาน (ยังไม่ได้ตรวจชื่อผู้รับ กรุณาแนบไฟล์ใบรับรอง)";
  }

  const rows = [
    ["รหัส", cert.certId],
    ["หลักสูตร", `${course.name} (${cert.courseCode})`],
    ["วันที่ออก", formatDate(cert.issuedAt)],
    ["สถานะ", revoked ? `เพิกถอนเมื่อ ${formatDate(cert.revokedAt)}` : "ใช้งานได้"],
    ["Wallet ผู้รับ", cert.recipient],
    ["ผู้ออก", cert.issuer],
    ["Hash บนเชน", cert.certHash]
  ];
  if (revoked) rows.push(["เหตุผลที่เพิกถอน", cert.revokeReason]);
  if (matches) rows.unshift(["ชื่อผู้รับ (ตรงกับ Hash)", file.recipientName]);
  box.append(resultCard(kind, title, rows));
  if (matches && !revoked) showCertificate(file, cert.issuedAt);
  showStatus("");
}

/* ---------- 6. Dashboard ---------- */
async function loadMine() {
  if (!account) await connect();
  const box = $("mineList");
  box.replaceChildren(el("p", "กำลังโหลด..."));
  const ids = await readContract().getCertificatesOf(account);
  const items = await Promise.all(ids.map(async (id) => {
    const cert = await readContract().getCertificate(id);
    const course = await readContract().getCourse(cert.courseCode);
    const revoked = cert.revokedAt !== 0n;
    const item = el("div", undefined, "item");
    const link = el("a", "ดูรายละเอียด");
    link.href = "?id=" + encodeURIComponent(id);
    item.append(
      el("strong", id, "mono"),
      el("span", revoked ? "ถูกเพิกถอน" : "ใช้งานได้", "badge " + (revoked ? "bad" : "ok")),
      el("p", `${course.name} (${cert.courseCode}) · ออกเมื่อ ${formatDate(cert.issuedAt)}`),
      link
    );
    return item;
  }));
  box.replaceChildren(...(items.length ? items : [el("p", "ยังไม่มีใบรับรองของ Wallet นี้")]));
}

/* ---------- 1. หลักสูตร ---------- */
async function loadCourses() {
  const codes = await readContract().getCourseCodes();
  const courses = await Promise.all(codes.map((code) => readContract().getCourse(code)));
  $("issueCourse").replaceChildren(...courses.map((c) => {
    const option = el("option", `${c.code} - ${c.name}`);
    option.value = c.code;
    return option;
  }));
  $("courseList").replaceChildren(...(courses.length ? courses.map((c) => {
    const item = el("div", undefined, "item");
    item.append(el("strong", `${c.code} - ${c.name}`), el("p", c.details));
    return item;
  }) : [el("p", "ยังไม่มีหลักสูตร")]));
}

async function createCourse() {
  const code = $("courseCode").value.trim().toUpperCase();
  await send("createCourse", [code, $("courseName").value.trim(), $("courseDetails").value.trim()]);
  $("courseForm").reset();
  await loadCourses();
  showStatus(`สร้างหลักสูตร ${code} แล้ว`);
}

/* ---------- 2-3. ออกใบรับรอง ---------- */
async function issue() {
  $("certificate").hidden = true;
  const courseCode = $("issueCourse").value;
  const recipientWallet = $("recipientWallet").value.trim();
  if (!courseCode) throw new Error("ยังไม่มีหลักสูตร กรุณาสร้างก่อน");
  if (!ethers.isAddress(recipientWallet)) throw new Error("Wallet ของผู้รับไม่ถูกต้อง");

  const course = await readContract().getCourse(courseCode);
  const file = {
    type: "SkillTrustCertificate",
    chainId: CONFIG.chainId,
    contract: readContract().target,
    certId: normalizeId($("certId").value),
    courseCode,
    courseName: course.name,
    recipientName: $("recipientName").value.trim().normalize("NFC"),
    recipientWallet: ethers.getAddress(recipientWallet),
    salt: ethers.hexlify(ethers.randomBytes(16))
  };
  await send("issueCertificate", [file.certId, courseCode, file.recipientWallet, certificateHash(file)]);
  const cert = await readContract().getCertificate(file.certId);
  showCertificate(file, cert.issuedAt || BigInt(Math.floor(Date.now() / 1000)));
  $("certId").value = newCertId();
  showStatus("ออกใบรับรองสำเร็จ กรุณาดาวน์โหลดไฟล์ .json ส่งให้ผู้รับก่อนปิดหน้านี้ (ระบบไม่เก็บชื่อไว้)");
}

/* ---------- 5. เพิกถอน ---------- */
async function revoke() {
  const id = normalizeId($("revokeId").value);
  await send("revokeCertificate", [id, $("revokeReason").value.trim()]);
  $("revokeForm").reset();
  showStatus(`เพิกถอน ${id} แล้ว`);
}

async function setIssuer(allowed) {
  const address = $("issuerAddress").value.trim();
  if (!ethers.isAddress(address)) throw new Error("Wallet ไม่ถูกต้อง");
  await send("setIssuer", [address, allowed]);
  showStatus(allowed ? "ให้สิทธิ์แล้ว" : "ถอนสิทธิ์แล้ว");
}

/* ---------- สแกน QR ---------- */
let scanner;
async function stopScan() {
  if (!scanner) return;
  const active = scanner;
  scanner = null;
  await active.stop();
  active.clear();
  $("scan").textContent = "สแกน QR Code";
}

async function scan() {
  if (scanner) return stopScan();
  const next = new Html5Qrcode("reader");
  await next.start({ facingMode: "environment" }, { fps: 10, qrbox: 220 }, async (text) => {
    // อ่านเฉพาะค่า id จาก QR ไม่เปิดลิงก์ภายนอก
    let id = null;
    try { id = new URL(text).searchParams.get("id"); } catch { /* ไม่ใช่ URL */ }
    if (!id) return showStatus("QR นี้ไม่ใช่ใบรับรองของระบบ", true);
    await stopScan();
    $("verifyId").value = id;
    run(null, verify);
  });
  scanner = next;
  $("scan").textContent = "ปิดกล้อง";
}

/* ---------- เริ่มต้น ---------- */
function openTab(name) {
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".tab").forEach((s) => (s.hidden = s.id !== "tab-" + name));
  $("certificate").hidden = true;
  showStatus("");
}

function onSubmit(formId, action) {
  $(formId).addEventListener("submit", (event) => {
    event.preventDefault();
    run(event.submitter, () => action(event.submitter));
  });
}

document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => openTab(b.dataset.tab)));
$("connect").addEventListener("click", (e) => run(e.target, connect));
$("loadMine").addEventListener("click", (e) => run(e.target, loadMine));
$("scan").addEventListener("click", (e) => run(e.target, scan));
$("print").addEventListener("click", () => window.print());
$("download").addEventListener("click", () => {
  const link = el("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(currentFile, null, 2)], { type: "application/json" }));
  link.download = currentFile.certId + ".json";
  link.click();
  URL.revokeObjectURL(link.href);
});
onSubmit("verifyForm", verify);
onSubmit("courseForm", createCourse);
onSubmit("issueForm", issue);
onSubmit("revokeForm", revoke);
onSubmit("issuerForm", (button) => setIssuer(button.value === "true"));

run(null, async () => {
  $("certId").value = newCertId();
  $("etherscan").href = "https://sepolia.etherscan.io/address/" + CONFIG.contractAddress;
  const id = new URLSearchParams(location.search).get("id");
  if (id) $("verifyId").value = id;
  await loadCourses();
  if (id) await verify();
});
