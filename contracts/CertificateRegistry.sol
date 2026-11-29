// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// SkillTrust Academy - ระบบออกและตรวจสอบใบรับรองดิจิทัล
/// ไม่เก็บข้อมูลส่วนบุคคลบนเชน เก็บเฉพาะ hash ของใบรับรอง
contract CertificateRegistry {
    struct Course {
        string code;
        string name;
        string details;
        uint256 createdAt;
    }

    struct Certificate {
        string certId;
        string courseCode;
        address recipient;
        bytes32 certHash;
        address issuer;
        uint256 issuedAt;
        uint256 revokedAt; // 0 = ยังใช้งานได้
        string revokeReason;
    }

    address public immutable admin;
    mapping(address => bool) public issuers;

    mapping(bytes32 => Course) private _courses;
    string[] private _courseCodes;
    mapping(bytes32 => Certificate) private _certificates;
    mapping(address => string[]) private _owned;

    event IssuerChanged(address indexed account, bool allowed);
    event CourseCreated(string code, string name);
    event CertificateIssued(string certId, address indexed recipient, bytes32 certHash, address indexed issuer);
    event CertificateRevoked(string certId, address indexed revokedBy, string reason);

    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin");
        _;
    }

    modifier onlyAuthorized() {
        require(msg.sender == admin || issuers[msg.sender], "Not authorized");
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    function setIssuer(address account, bool allowed) external onlyAdmin {
        require(account != address(0), "Invalid address");
        issuers[account] = allowed;
        emit IssuerChanged(account, allowed);
    }

    // 1. ลงทะเบียนหลักสูตร
    function createCourse(string calldata code, string calldata name, string calldata details) external onlyAdmin {
        require(bytes(code).length > 0 && bytes(name).length > 0, "Code and name required");
        bytes32 key = _key(code);
        require(_courses[key].createdAt == 0, "Course already exists");
        _courses[key] = Course(code, name, details, block.timestamp);
        _courseCodes.push(code);
        emit CourseCreated(code, name);
    }

    // 2-3. ออกใบรับรองและบันทึก hash
    function issueCertificate(
        string calldata certId,
        string calldata courseCode,
        address recipient,
        bytes32 certHash
    ) external onlyAuthorized {
        require(bytes(certId).length > 0, "Certificate ID required");
        require(_courses[_key(courseCode)].createdAt != 0, "Course not found");
        require(recipient != address(0), "Invalid recipient");
        require(certHash != bytes32(0), "Hash required");

        Certificate storage c = _certificates[_key(certId)];
        require(c.issuedAt == 0, "Certificate ID already used");

        c.certId = certId;
        c.courseCode = courseCode;
        c.recipient = recipient;
        c.certHash = certHash;
        c.issuer = msg.sender;
        c.issuedAt = block.timestamp;
        _owned[recipient].push(certId);

        emit CertificateIssued(certId, recipient, certHash, msg.sender);
    }

    // 5. เพิกถอน (ประวัติการออกยังอยู่)
    function revokeCertificate(string calldata certId, string calldata reason) external onlyAuthorized {
        Certificate storage c = _certificates[_key(certId)];
        require(c.issuedAt != 0, "Certificate not found");
        require(c.revokedAt == 0, "Already revoked");
        require(bytes(reason).length > 0, "Reason required");
        c.revokedAt = block.timestamp;
        c.revokeReason = reason;
        emit CertificateRevoked(certId, msg.sender, reason);
    }

    // 4. ตรวจสอบ (issuedAt = 0 หมายถึงไม่พบ)
    function getCertificate(string calldata certId) external view returns (Certificate memory) {
        return _certificates[_key(certId)];
    }

    // 6. รายการใบรับรองของ wallet
    function getCertificatesOf(address recipient) external view returns (string[] memory) {
        return _owned[recipient];
    }

    function getCourse(string calldata code) external view returns (Course memory) {
        return _courses[_key(code)];
    }

    function getCourseCodes() external view returns (string[] memory) {
        return _courseCodes;
    }

    function _key(string memory value) private pure returns (bytes32) {
        return keccak256(bytes(value));
    }
}
