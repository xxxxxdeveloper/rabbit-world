# rabbit-world
# rabbit-world — sarn-fun rabbit land

เว็บแนะนำกระต่ายแบบชั่วคราว (Static Site) สำหรับเปิดดูข้อมูลและสแกน **QR Code** ทั้งในและนอกฟาร์ม ก่อนต่อยอดไปสู่ **rabbitworld cloud** ในอนาคต

* **ลิงก์เว็บ:** `https://rabbit-world.xxxxx-developer.workers.dev`
* **โฮสติ้ง:** Cloudflare Workers (Static Assets) — ผูกกับ GitHub repo นี้ (`git push` แล้ว Deploy อัตโนมัติ)
* **Backend:** ไม่มี (ไม่ใช้ Supabase / ไม่เรียก API ภายนอก) ใช้ข้อมูลจากไฟล์ใน repo ทั้งหมด

---

## โครงสร้างไฟล์

```text
rabbit-world/
├── index.html          # หน้าหลัก: แสดงการ์ดกระต่ายทั้งหมด + รองรับเปิดรายตัวด้วย ?id=...
├── infographic.html    # หน้าโชว์รูป Infographic ฟาร์มและการดูแลกระต่าย
├── owner.html          # หน้าแนะนำฟาร์ม sarn-fun rabbit land และข้อมูลติดต่อ
├── nav.html            # (ไฟล์เดิม) แถบเมนูนำทาง
├── rabbits.json        # ข้อมูลกระต่ายทั้งหมด (id, ชื่อ, สายพันธุ์, รูป, บันทึก)
├── images/             # รูปกระต่าย (เช่น rb-001.jpg) และ infographic-farm.png
└── README.md           # คู่มือเตือนตัวเองไฟล์นี้
