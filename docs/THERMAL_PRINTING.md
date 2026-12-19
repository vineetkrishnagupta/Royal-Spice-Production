# Thermal Printer Configuration Guide (58mm / 80mm / A4)

This POS uses dedicated CSS `@media print` layouts (`thermal-58mm`, `thermal-80mm`, `thermal-A4`) for:
1. **Customer Tax Invoice / Receipt** (with optional restaurant logo, GSTIN, FSSAI, CGST+SGST / IGST breakup, and duplicate watermark on reprints).
2. **Kitchen Order Ticket (KOT)** (excludes payment totals; marks reprints clearly).
3. **Order Token** (counter pickup slip).

---

## 1. Configuring OS Printer Driver (Windows / macOS)

1. Connect your USB or Ethernet/LAN thermal printer (e.g., Epson TM-T82, TVS RP-3200, Rugtek RP80, Retsol RTP80, or 58mm Bluetooth/USB printers).
2. Install the official vendor printer driver and set the default paper size in your OS Printer Preferences:
   - **80mm Roll**: `80mm x 297mm` (or `72mm` printable width / `Continuous Roll`)
   - **58mm Roll**: `58mm x 297mm` (or `48mm` printable width)
3. In **Settings → Printers & Setup Guide**, choose your default paper width (`58mm`, `80mm`, or `A4`) and add your kitchen station printers for reference.

---

## 2. Browser Print Dialog Settings (First-Time Setup)

When the **Print Preview** modal opens and you click **Print Now**:
1. Select your thermal printer as **Destination**.
2. Expand **More Settings**:
   - **Paper Size**: Choose `80mm` or `58mm` (matching your printer roll).
   - **Margins**: Set to **None**.
   - **Headers and Footers**: **Uncheck** (removes browser URL and page numbers).
   - **Background Graphics**: Checked (optional, improves contrast for reprint badges).
   - **Scale**: `Default (100%)`.

Chrome/Edge remembers these settings per printer for subsequent prints.

---

## 3. Optional Dedicated POS Kiosk Mode (Chrome)
For high-speed counter billing on a dedicated Windows/Linux POS terminal where the cashier wants fewer print confirmations:
- Launch Chrome with `--kiosk-printing` pointing to your POS URL (with the 80mm thermal printer set as the OS default printer).
- Note: Standard browser tabs without `--kiosk-printing` will always show the browser print dialog due to browser security sandboxing. Direct silent multi-station ESC/POS printing across LAN kitchen printers requires a local desktop print-bridge daemon (planned as a separate native helper, not claimed as browser-native).
