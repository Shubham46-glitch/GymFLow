from io import BytesIO
from typing import Any, Dict
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


def _fmt_money(amount_minor: int, currency: str = "INR") -> str:
    major = amount_minor / 100
    formatted = f"{major:,.0f}" if major.is_integer() else f"{major:,.2f}"
    code = currency.upper() if currency else "INR"
    return f"{code} {formatted}"


def _draw_brand_header(
    pdf: canvas.Canvas,
    *,
    width: float,
    height: float,
    gym_doc: Dict[str, Any],
    doc_label: str,
    doc_number: str,
    doc_subref: str,
) -> float:
    """Render shared GymFlow top dark header band with barbell emblem and document metadata."""
    gym_name = str(gym_doc.get("name") or "GymFlow")
    gym_phone = str(gym_doc.get("phone") or "")
    gym_email = str(gym_doc.get("email") or "")
    gym_address = str(gym_doc.get("address") or "")

    header_h = 104
    pdf.setFillColor(colors.HexColor("#111317"))
    pdf.rect(0, height - header_h, width, header_h, stroke=0, fill=1)

    logo_x, logo_y = 44, height - 70
    pdf.setFillColor(colors.HexColor("#F97316"))
    pdf.roundRect(logo_x, logo_y, 38, 38, 8, stroke=0, fill=1)
    pdf.setFillColor(colors.HexColor("#111317"))
    pdf.rect(logo_x + 9, logo_y + 17.5, 20, 3, stroke=0, fill=1)
    pdf.roundRect(logo_x + 7, logo_y + 11, 4, 16, 1.5, stroke=0, fill=1)
    pdf.roundRect(logo_x + 27, logo_y + 11, 4, 16, 1.5, stroke=0, fill=1)

    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.setFont("Helvetica-Bold", 19)
    pdf.drawString(logo_x + 50, height - 49, gym_name)

    contact_parts = [p for p in [gym_phone, gym_email] if p]
    pdf.setFillColor(colors.HexColor("#9CA3AF"))
    pdf.setFont("Helvetica", 9.5)
    if contact_parts:
        pdf.drawString(logo_x + 50, height - 65, "  |  ".join(contact_parts))
    if gym_address:
        pdf.drawString(logo_x + 50, height - 79, gym_address[:90])

    pdf.setFillColor(colors.HexColor("#FB923C"))
    pdf.setFont("Helvetica-Bold", 11)
    pdf.drawRightString(width - 44, height - 45, doc_label)
    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawRightString(width - 44, height - 63, doc_number)
    pdf.setFillColor(colors.HexColor("#9CA3AF"))
    pdf.setFont("Helvetica", 9)
    pdf.drawRightString(width - 44, height - 78, doc_subref)
    return height - 138


def generate_payment_receipt_pdf(
    *,
    gym_doc: Dict[str, Any],
    payment: Dict[str, Any],
) -> bytes:
    """Render a production-grade branded PDF payment receipt using ReportLab."""
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    currency = str(gym_doc.get("currency") or "INR")

    pdf.setTitle(f"Payment Receipt {payment['receiptNumber']}")
    y = _draw_brand_header(
        pdf,
        width=width,
        height=height,
        gym_doc=gym_doc,
        doc_label="PAYMENT RECEIPT",
        doc_number=str(payment["receiptNumber"]),
        doc_subref=f"TXN: {payment['transactionId']}",
    )
    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
    pdf.roundRect(44, y - 92, width - 88, 92, 8, stroke=1, fill=1)

    pdf.setFillColor(colors.HexColor("#6B7280"))
    pdf.setFont("Helvetica-Bold", 8.5)
    pdf.drawString(60, y - 20, "BILLED TO MEMBER")
    pdf.drawString(width / 2 + 12, y - 20, "TRANSACTION METADATA")

    pdf.setFillColor(colors.HexColor("#111827"))
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(60, y - 38, str(payment["memberName"]))
    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColor(colors.HexColor("#4B5563"))
    pdf.drawString(60, y - 54, f"Member ID: {payment['memberCode']}")
    pdf.drawString(60, y - 70, f"Membership Plan: {payment['planName']}")

    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColor(colors.HexColor("#111827"))
    pdf.drawString(width / 2 + 12, y - 38, f"Payment Date: {payment['paymentDate']}")
    method_label = str(payment["method"]).replace("_", " ")
    pdf.drawString(width / 2 + 12, y - 54, f"Payment Method: {method_label}")
    pdf.drawString(
        width / 2 + 12,
        y - 70,
        f"Recorded By: {payment['recordedByName']} ({payment['recordedByRole']})",
    )
    if payment.get("referenceId"):
        pdf.setFillColor(colors.HexColor("#4B5563"))
        pdf.setFont("Helvetica", 8.5)
        pdf.drawString(width / 2 + 12, y - 84, f"Reference ID: {payment['referenceId']}")

    # Financial Ledger Breakdown Table
    table_top = y - 122
    pdf.setFillColor(colors.HexColor("#111317"))
    pdf.roundRect(44, table_top - 28, width - 88, 28, 4, stroke=0, fill=1)
    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.setFont("Helvetica-Bold", 9.5)
    pdf.drawString(60, table_top - 18, "PAYMENT DESCRIPTION")
    pdf.drawRightString(width - 60, table_top - 18, "AMOUNT")

    is_reversal = payment.get("entryType") == "REVERSAL"
    rows = [
        ("Total Membership Fee", _fmt_money(int(payment["totalFee"]), currency), False),
        ("Previously Paid Amount", _fmt_money(int(payment["previouslyPaid"]), currency), False),
        (
            "Amount Reversed in This Entry" if is_reversal else "Amount Received in This Transaction",
            ("-" if is_reversal else "") + _fmt_money(int(payment["amount"]), currency),
            True,
        ),
        ("Remaining Balance", _fmt_money(int(payment["remainingBalanceAfter"]), currency), False),
    ]

    row_y = table_top - 28
    for label, val, highlight in rows:
        row_h = 34
        row_y -= row_h
        if highlight:
            pdf.setFillColor(colors.HexColor("#FFF7ED"))
            pdf.rect(44, row_y, width - 88, row_h, stroke=0, fill=1)
        pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
        pdf.line(44, row_y, width - 44, row_y)

        pdf.setFillColor(colors.HexColor("#111827") if highlight else colors.HexColor("#374151"))
        pdf.setFont("Helvetica-Bold" if highlight else "Helvetica", 10.5)
        pdf.drawString(60, row_y + 12, label)
        pdf.setFillColor(colors.HexColor("#EA580C") if highlight else colors.HexColor("#111827"))
        pdf.setFont("Helvetica-Bold", 11 if highlight else 10.5)
        pdf.drawRightString(width - 60, row_y + 12, val)

    # Status Pill Box
    status_y = row_y - 42
    pay_status = str(payment.get("membershipPaymentStatusAfter", "PENDING")).replace("_", " ")
    if payment.get("isReversed"):
        pay_status = f"ORIGINAL REVERSED • CURRENT STATUS: {pay_status}"
    pdf.setFillColor(colors.HexColor("#F3F4F6"))
    pdf.roundRect(44, status_y, width - 88, 28, 6, stroke=0, fill=1)
    pdf.setFillColor(colors.HexColor("#111827"))
    pdf.setFont("Helvetica-Bold", 9.5)
    pdf.drawString(60, status_y + 10, f"Membership Payment Status: {pay_status}")

    notes = payment.get("reversalReason") or payment.get("notes")
    if notes:
        pdf.setFont("Helvetica", 9)
        pdf.setFillColor(colors.HexColor("#4B5563"))
        pdf.drawString(44, status_y - 22, f"Notes: {str(notes)[:110]}")

    # Footer
    pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
    pdf.line(44, 72, width - 44, 72)
    pdf.setFillColor(colors.HexColor("#6B7280"))
    pdf.setFont("Helvetica", 8.5)
    pdf.drawString(44, 54, "This is a system-generated immutable receipt from GymFlow.")
    pdf.drawRightString(width - 44, 54, f"Generated UTC: {payment.get('createdAt', '')[:19]}Z")

    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def generate_salary_slip_pdf(
    *,
    gym_doc: Dict[str, Any],
    payment: Dict[str, Any],
) -> bytes:
    """Render a branded monthly/hourly Staff Salary Slip PDF using ReportLab."""
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    currency = str(gym_doc.get("currency") or "INR")

    pdf.setTitle(f"Salary Slip {payment['slipNumber']}")
    y = _draw_brand_header(
        pdf,
        width=width,
        height=height,
        gym_doc=gym_doc,
        doc_label="STAFF SALARY SLIP",
        doc_number=str(payment["slipNumber"]),
        doc_subref=f"PAY: {payment['paymentId']}",
    )

    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
    pdf.roundRect(44, y - 92, width - 88, 92, 8, stroke=1, fill=1)

    pdf.setFillColor(colors.HexColor("#6B7280"))
    pdf.setFont("Helvetica-Bold", 8.5)
    pdf.drawString(60, y - 20, "EMPLOYEE DETAILS")
    pdf.drawString(width / 2 + 12, y - 20, "PAYOUT DETAILS")

    pdf.setFillColor(colors.HexColor("#111827"))
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(60, y - 38, str(payment["staffName"]))
    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColor(colors.HexColor("#4B5563"))
    pdf.drawString(60, y - 54, f"Staff ID: {payment['staffId']}  |  {payment.get('designation', '')}")
    pdf.drawString(60, y - 70, f"Pay Period: {payment['salaryMonth']} ({payment.get('salaryType', 'MONTHLY')})")

    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColor(colors.HexColor("#111827"))
    pdf.drawString(width / 2 + 12, y - 38, f"Payment Date: {payment['paymentDate']}")
    method_label = str(payment["method"]).replace("_", " ")
    pdf.drawString(width / 2 + 12, y - 54, f"Method: {method_label}")
    pdf.drawString(width / 2 + 12, y - 70, f"Authorized By: {payment.get('recordedByName', 'Owner')}")
    if payment.get("referenceId"):
        pdf.setFillColor(colors.HexColor("#4B5563"))
        pdf.setFont("Helvetica", 8.5)
        pdf.drawString(width / 2 + 12, y - 84, f"Reference ID: {payment['referenceId']}")

    table_top = y - 122
    pdf.setFillColor(colors.HexColor("#111317"))
    pdf.roundRect(44, table_top - 28, width - 88, 28, 4, stroke=0, fill=1)
    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.setFont("Helvetica-Bold", 9.5)
    pdf.drawString(60, table_top - 18, "COMPENSATION COMPONENT")
    pdf.drawRightString(width - 60, table_top - 18, "AMOUNT")

    rows = [
        ("Base Salary / Gross Pay", _fmt_money(int(payment["baseAmount"]), currency), False),
        ("Bonus (+)", _fmt_money(int(payment["bonus"]), currency), False),
        ("Deductions (-)", _fmt_money(int(payment["deduction"]), currency), False),
        ("Net Payable Salary", _fmt_money(int(payment["netPayable"]), currency), False),
        ("Previously Paid (This Month)", _fmt_money(int(payment["previouslyPaid"]), currency), False),
        ("Salary Paid in This Transaction", _fmt_money(int(payment["amount"]), currency), True),
        ("Remaining Payable Balance", _fmt_money(int(payment["remainingAfter"]), currency), False),
    ]

    row_y = table_top - 28
    for label, val, highlight in rows:
        row_h = 30
        row_y -= row_h
        if highlight:
            pdf.setFillColor(colors.HexColor("#FFF7ED"))
            pdf.rect(44, row_y, width - 88, row_h, stroke=0, fill=1)
        pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
        pdf.line(44, row_y, width - 44, row_y)

        pdf.setFillColor(colors.HexColor("#111827") if highlight else colors.HexColor("#374151"))
        pdf.setFont("Helvetica-Bold" if highlight else "Helvetica", 10)
        pdf.drawString(60, row_y + 10, label)
        pdf.setFillColor(colors.HexColor("#EA580C") if highlight else colors.HexColor("#111827"))
        pdf.setFont("Helvetica-Bold", 10.5 if highlight else 10)
        pdf.drawRightString(width - 60, row_y + 10, val)

    notes = payment.get("notes")
    if notes:
        pdf.setFont("Helvetica", 9)
        pdf.setFillColor(colors.HexColor("#4B5563"))
        pdf.drawString(44, row_y - 24, f"Notes: {str(notes)[:110]}")

    pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
    pdf.line(44, 72, width - 44, 72)
    pdf.setFillColor(colors.HexColor("#6B7280"))
    pdf.setFont("Helvetica", 8.5)
    pdf.drawString(44, 54, "This is an official system-generated GymFlow Salary Slip.")
    pdf.drawRightString(width - 44, 54, f"Generated UTC: {str(payment.get('createdAt', ''))[:19]}Z")

    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def generate_enrollment_bill_pdf(
    *,
    gym_doc: Dict[str, Any],
    bill: Dict[str, Any],
) -> bytes:
    """Render a branded PDF Membership Enrollment Bill & Receipt using ReportLab."""
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    currency = str(bill.get("currency") or gym_doc.get("currency") or "INR")

    bill_number = str(bill.get("receiptNumber") or f"BILL-{bill['memberCode']}-{bill['startDate'].replace('-', '')}")
    sub_ref = f"TXN: {bill['transactionId']}" if bill.get("transactionId") else f"MEMBER: {bill['memberCode']}"
    is_renewal = bill.get("emailType") == "RENEWAL"
    doc_label = "RENEWAL BILL & RECEIPT" if is_renewal else "ENROLLMENT BILL"

    pdf.setTitle(f"{doc_label} {bill_number}")
    y = _draw_brand_header(
        pdf,
        width=width,
        height=height,
        gym_doc=gym_doc,
        doc_label=doc_label,
        doc_number=bill_number,
        doc_subref=sub_ref,
    )

    # Member & Billing Summary Box
    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
    pdf.roundRect(44, y - 108, width - 88, 108, 8, stroke=1, fill=1)

    pdf.setFillColor(colors.HexColor("#6B7280"))
    pdf.setFont("Helvetica-Bold", 8.5)
    pdf.drawString(60, y - 20, "BILLED TO MEMBER")
    pdf.drawString(width / 2 + 12, y - 20, "ENROLLMENT & PAYMENT DETAILS")

    pdf.setFillColor(colors.HexColor("#111827"))
    pdf.setFont("Helvetica-Bold", 12)
    pdf.drawString(60, y - 38, str(bill["memberName"]))
    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColor(colors.HexColor("#4B5563"))
    pdf.drawString(60, y - 54, f"Member ID: {bill['memberCode']}")
    if bill.get("recipientEmail"):
        pdf.drawString(60, y - 70, f"Email: {str(bill['recipientEmail'])[:42]}")
    tier_suffix = f" ({bill['tierLabel']})" if bill.get("tierLabel") else ""
    pdf.drawString(60, y - 86, f"Plan: {bill['planName']}{tier_suffix}"[:48])

    pdf.setFont("Helvetica", 9.5)
    pdf.setFillColor(colors.HexColor("#111827"))
    pdf.drawString(width / 2 + 12, y - 38, f"Validity: {bill['startDate']} to {bill['endDate']}")
    paid_amt = int(bill["amountPaid"])
    method_str = str(bill.get("paymentMethod") or ("Pending Settlement" if paid_amt == 0 else "UPI")).replace("_", " ")
    pdf.drawString(width / 2 + 12, y - 54, f"Payment Method: {method_str}")
    date_label = bill.get("paymentDate") or bill["startDate"]
    pdf.drawString(width / 2 + 12, y - 70, f"Billing Date: {date_label}")
    due_label = bill.get("paymentDueDate") or "Settled"
    pdf.drawString(width / 2 + 12, y - 86, f"Payment Due Date: {due_label}")
    if bill.get("recordedByName"):
        pdf.setFillColor(colors.HexColor("#4B5563"))
        pdf.setFont("Helvetica", 8.5)
        pdf.drawString(width / 2 + 12, y - 100, f"Issued By: {bill['recordedByName']}")

    # Financial Breakdown Table
    table_top = y - 134
    pdf.setFillColor(colors.HexColor("#111317"))
    pdf.roundRect(44, table_top - 28, width - 88, 28, 4, stroke=0, fill=1)
    pdf.setFillColor(colors.HexColor("#F8FAFC"))
    pdf.setFont("Helvetica-Bold", 9.5)
    pdf.drawString(60, table_top - 18, "BILL ITEM DESCRIPTION")
    pdf.drawRightString(width - 60, table_top - 18, "AMOUNT")

    total_fee = int(bill["totalFee"])
    remaining = int(bill["remainingBalance"])
    rows = [
        (f"Membership Plan Fee — {bill['planName']}", _fmt_money(total_fee, currency), False),
        ("Amount Paid Now", _fmt_money(paid_amt, currency), True),
        ("Remaining Balance Due", _fmt_money(remaining, currency), False),
    ]

    row_y = table_top - 28
    for label, val, highlight in rows:
        row_h = 34
        row_y -= row_h
        if highlight:
            pdf.setFillColor(colors.HexColor("#FFF7ED"))
            pdf.rect(44, row_y, width - 88, row_h, stroke=0, fill=1)
        pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
        pdf.line(44, row_y, width - 44, row_y)

        pdf.setFillColor(colors.HexColor("#111827") if highlight else colors.HexColor("#374151"))
        pdf.setFont("Helvetica-Bold" if highlight else "Helvetica", 10.5)
        pdf.drawString(60, row_y + 12, label)
        pdf.setFillColor(colors.HexColor("#EA580C") if highlight else colors.HexColor("#111827"))
        pdf.setFont("Helvetica-Bold", 11 if highlight else 10.5)
        pdf.drawRightString(width - 60, row_y + 12, val)

    # Payment Status Bar
    if remaining == 0:
        pay_status = "PAID IN FULL"
    elif paid_amt > 0:
        pay_status = "PARTIALLY PAID"
    else:
        pay_status = "PAYMENT PENDING"

    status_y = row_y - 42
    pdf.setFillColor(colors.HexColor("#F3F4F6"))
    pdf.roundRect(44, status_y, width - 88, 28, 6, stroke=0, fill=1)
    pdf.setFillColor(colors.HexColor("#111827"))
    pdf.setFont("Helvetica-Bold", 9.5)
    pdf.drawString(60, status_y + 10, f"Billing Status: {pay_status}")

    # Included Plan Benefits
    benefits = [str(b).strip() for b in (bill.get("benefits") or []) if str(b).strip()]
    if benefits:
        ben_y = status_y - 26
        pdf.setFillColor(colors.HexColor("#111827"))
        pdf.setFont("Helvetica-Bold", 9.5)
        pdf.drawString(44, ben_y, "INCLUDED PLAN BENEFITS:")
        pdf.setFont("Helvetica", 9)
        pdf.setFillColor(colors.HexColor("#4B5563"))
        for idx, item in enumerate(benefits[:8]):
            line_y = ben_y - 16 * (idx + 1)
            if line_y < 95:
                break
            pdf.drawString(54, line_y, f"- {item[:95]}")

    pdf.setStrokeColor(colors.HexColor("#E5E7EB"))
    pdf.line(44, 72, width - 44, 72)
    pdf.setFillColor(colors.HexColor("#6B7280"))
    pdf.setFont("Helvetica", 8.5)
    pdf.drawString(44, 54, f"Thank you for training with {gym_doc.get('name') or 'GymFlow'}.")
    pdf.drawRightString(width - 44, 54, f"Plan Start: {bill['startDate']}")

    pdf.showPage()
    pdf.save()
    return buffer.getvalue()
