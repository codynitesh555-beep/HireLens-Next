from fastapi.testclient import TestClient

from app import main

client = TestClient(main.app)


def test_health_allows_configured_frontend_origin():
    origin = main.cors_origins[0]
    response = client.get("/health", headers={"Origin": origin})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


def make_pdf(lines: list[str]) -> bytes:
    commands = ["BT /F1 12 Tf 50 750 Td"]
    for index, line in enumerate(lines):
        escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        commands.append(f"({escaped}) Tj")
        if index < len(lines) - 1:
            commands.append("0 -18 Td")
    commands.append("ET")
    stream = "\n".join(commands).encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
    ]
    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for number, obj in enumerate(objects, 1):
        offsets.append(len(output))
        output.extend(f"{number} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref = len(output)
    output.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode())
    output.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF".encode())
    return bytes(output)


def test_synthetic_pdf_parse_and_profile_integration():
    pdf = make_pdf([
        "Jordan Rivera", "jordan@example.test", "Experience", "Senior Engineer at Acme",
        "2021 - Present", "- Built Python and React services", "Education",
        "B.S. Computer Science, 2019", "Projects", "- Candidate portal using FastAPI",
    ])
    response = client.post("/api/v1/parse-resume", files={"file": ("synthetic.pdf", pdf, "application/pdf")})
    assert response.status_code == 200, response.text
    profile = response.json()["profile"]
    assert profile["name"] == "Jordan Rivera"
    assert profile["email"] == "jordan@example.test"
    assert "python" in profile["skills"] and "react" in profile["skills"]
    assert profile["experience"][0]["role"] == "Senior Engineer"
    assert profile["experience"][0]["company"] == "Acme"
    assert "Built Python and React services" in profile["experience"][0]["description"]
    assert profile["education"][0]["institution"] is None
    assert profile["projects"] == ["Candidate portal using FastAPI"]


def test_pdf_validation_and_unknown_fields():
    bad = client.post("/api/v1/parse-resume", files={"file": ("resume.pdf", b"not pdf", "application/pdf")})
    assert bad.status_code == 400
    parsed = main.extract_profile("Unknown professional\nNo dates or contact details")
    assert parsed.email is None and parsed.phone is None
    assert parsed.experience == [] and parsed.education == []


def test_scanned_pdf_returns_clear_error_when_ocr_dependencies_are_missing(monkeypatch):
    monkeypatch.setenv("OCR_ENABLED", "true")
    monkeypatch.setattr(main, "_ocr_pdf", lambda _: (_ for _ in ()).throw(main.OCRUnavailable("OCR dependencies unavailable")))
    response = client.post("/api/v1/parse-resume", files={"file": ("scan.pdf", make_pdf([]), "application/pdf")})
    assert response.status_code == 422
    assert response.json()["detail"] == "OCR dependencies unavailable"


def test_optional_ocr_pipeline_can_return_extracted_text(monkeypatch):
    monkeypatch.setenv("OCR_ENABLED", "true")
    monkeypatch.setattr(main, "_ocr_pdf", lambda _: "Taylor Morgan\nPython engineer with project evidence")
    response = client.post("/api/v1/parse-resume", files={"file": ("scan.pdf", make_pdf([]), "application/pdf")})
    assert response.status_code == 200
    assert response.json()["profile"]["name"] == "Taylor Morgan"
    assert any("OCR was used" in warning for warning in response.json()["warnings"])


def test_ocr_reports_missing_system_binary_without_crashing(monkeypatch):
    monkeypatch.setattr(main.shutil, "which", lambda _: None)
    try:
        main._ocr_pdf(make_pdf([]))
    except main.OCRUnavailable as error:
        assert "Tesseract" in str(error) and "Poppler" in str(error)
    else:
        raise AssertionError("OCR must report an unavailable system dependency")
