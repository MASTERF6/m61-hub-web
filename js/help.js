const faqs = [
  {category:"Akun",q:"Bagaimana cara membuat akun M61 Hub?",a:"Buka halaman Register, isi email dan kata sandi, lalu ikuti proses verifikasi jika diminta. Gunakan email yang bisa kamu akses karena email akun dipakai untuk identifikasi pesanan."},
  {category:"Akun",q:"Saya tidak bisa login. Apa yang harus dilakukan?",a:"Pastikan email dan kata sandi benar, lalu coba muat ulang halaman. Jika lupa kata sandi, gunakan fitur pemulihan kata sandi yang tersedia pada halaman Login. Jangan pernah membagikan kata sandi atau kode verifikasi kepada siapa pun."},
  {category:"Pembelian",q:"Bagaimana cara membeli produk Paid?",a:"Buka detail produk, pilih Beli Sekarang atau Tambah ke Keranjang. Untuk Beli Sekarang, periksa voucher jika ada, baca total, centang persetujuan, lalu tekan Konfirmasi & Buat Pesanan. Setelah pesanan berhasil dibuat, lanjutkan konfirmasi pembayaran melalui WhatsApp."},
  {category:"Pembelian",q:"Apakah pembayaran otomatis terverifikasi?",a:"Belum. Pembayaran M61 Hub masih diverifikasi secara manual oleh admin. Membuat pesanan tidak berarti pembayaran sudah diterima atau akses langsung aktif."},
  {category:"Pembelian",q:"Di mana saya melihat status pesanan?",a:"Buka My Library, lalu lihat bagian Riwayat Pesanan. Di sana tersedia status Menunggu, Disetujui, atau Ditolak beserta ID checkout."},
  {category:"Voucher",q:"Bagaimana cara menggunakan kode voucher?",a:"Masukkan kode pada kolom Kode voucher saat checkout, lalu tekan Periksa Voucher. Jika kode valid, ringkasan subtotal, diskon, dan total akan diperbarui. Jika kode diubah, periksa ulang sebelum membuat pesanan."},
  {category:"Akses Produk",q:"Kapan produk muncul di My Library?",a:"Produk Paid akan tersedia setelah admin memverifikasi pembayaran dan menyetujui pesanan. Periksa My Library untuk melihat akses yang aktif."},
  {category:"Akses Produk",q:"Mengapa akses produk saya sudah berakhir?",a:"Beberapa produk memiliki masa akses terbatas. My Library menampilkan tanggal berakhirnya akses. Jika masa akses habis, hubungi admin untuk menanyakan kemungkinan perpanjangan."},
  {category:"Akses Produk",q:"Pesanan sudah disetujui, tetapi produk tidak terlihat. Apa yang harus saya cek?",a:"Pastikan kamu login dengan akun yang sama saat membuat pesanan. Muat ulang My Library dan periksa apakah masa akses masih aktif. Jika tetap bermasalah, siapkan ID checkout saat menghubungi admin."},
  {category:"Fitur",q:"Apa perbedaan Wishlist dan Keranjang?",a:"Wishlist menyimpan produk yang ingin kamu lihat lagi nanti. Keranjang menyimpan produk Paid yang ingin kamu checkout bersama."},
  {category:"Fitur",q:"Siapa yang bisa memberikan ulasan produk?",a:"Ulasan hanya dapat diberikan oleh akun yang memiliki pesanan disetujui dan akses produk yang masih aktif. Satu akun hanya dapat memberikan satu ulasan untuk setiap produk, dan ulasan tersebut dapat diperbarui selama akses aktif."},
  {category:"Keamanan",q:"Apakah saya boleh membagikan password atau token akun?",a:"Jangan bagikan password, kode verifikasi, token, atau informasi rahasia akun kepada siapa pun, termasuk pihak yang mengaku sebagai admin. Admin tidak membutuhkan password kamu."}
];

const search = document.getElementById("faqSearch");
const categoriesNode = document.getElementById("faqCategories");
const list = document.getElementById("faqList");
let activeCategory = "Semua";

function renderCategories() {
  const categories = ["Semua", ...new Set(faqs.map(item => item.category))];
  categoriesNode.replaceChildren();
  for (const category of categories) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip" + (category === activeCategory ? " active" : "");
    button.textContent = category;
    button.addEventListener("click", () => {
      activeCategory = category;
      renderCategories();
      renderFaqs();
    });
    categoriesNode.append(button);
  }
}

function renderFaqs() {
  const query = search.value.trim().toLocaleLowerCase("id");
  const filtered = faqs.filter(item => {
    const categoryMatch = activeCategory === "Semua" || item.category === activeCategory;
    const textMatch = (item.q + " " + item.a + " " + item.category).toLocaleLowerCase("id").includes(query);
    return categoryMatch && textMatch;
  });
  list.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "Belum ada jawaban yang cocok. Coba kata kunci lain atau pilih kategori Semua.";
    list.append(empty);
    return;
  }
  for (const item of filtered) {
    const details = document.createElement("details");
    details.className = "faq";
    const summary = document.createElement("summary");
    summary.textContent = item.q;
    const answer = document.createElement("div");
    answer.className = "answer";
    answer.textContent = item.a;
    details.append(summary, answer);
    list.append(details);
  }
}

search.addEventListener("input", renderFaqs);
renderCategories();
renderFaqs();
