# ระบบออกและตรวจสอบใบรับรองดิจิทัล (CSI301)

> โปรเจกต์การศึกษา CSI301 ใช้ Sepolia testnet เท่านั้น ไม่มีเงินจริง ไม่ขอ seed phrase หรือ private key
Blockchain Digital Certificate Verification System - SkillTrust Academy

- รหัสนักศึกษา: 66088226
- ชื่อ-สกุล: กันณพิช เบ้าศรี
- เว็บไซต์: https://raccoonkannapit.github.io/CSI301-certificate-dapp/
- Smart Contract (Sepolia): `0x6159D5D2552EC1B93dc4Ccf523046254dF17bA58`

## ฟังก์ชัน
1. ลงทะเบียนหลักสูตร (ผู้ดูแลระบบ)
2. ออกใบรับรอง (ผู้ดูแลระบบ หรือผู้ที่ได้รับสิทธิ์)
3. บันทึก Hash ของใบรับรองบน Blockchain
4. ตรวจสอบด้วยรหัสใบรับรอง / QR Code / ไฟล์ใบรับรอง (ไม่ต้องมี Wallet)
5. เพิกถอนใบรับรอง โดยยังเก็บประวัติไว้
6. Dashboard ดูใบรับรองของ Wallet ตนเอง

## กฎทางธุรกิจ
- รหัสใบรับรองและรหัสหลักสูตรห้ามซ้ำ
- ผู้ไม่มีสิทธิ์ออกหรือเพิกถอนไม่ได้ (ตรวจใน Smart Contract)
- ไม่เก็บชื่อผู้รับบน Blockchain: ชื่ออยู่ในไฟล์ใบรับรอง (.json) บนเชนเก็บเฉพาะ Hash ที่ผสม salt แบบสุ่ม
  (Wallet ของผู้รับถูกบันทึกบนเชนเพื่อใช้กับ Dashboard)

## วิธีใช้
1. Connect MetaMask (เครือข่าย Sepolia)
2. ผู้ดูแลระบบ: สร้างหลักสูตร
3. ออก / เพิกถอน: ออกใบรับรอง แล้วดาวน์โหลดไฟล์ .json และพิมพ์เป็น PDF
4. ตรวจสอบ: กรอกรหัสหรือสแกน QR แล้วแนบไฟล์ .json เพื่อตรวจชื่อผู้รับ

Smart Contract: `contracts/CertificateRegistry.sol` · ใช้ ethers.js v6
