import { supabase } from "./supabase.js";

const state = document.getElementById("detailState");
const panel = document.getElementById("detailPanel");
const accessArea = document.getElementById("accessArea");
const PRODUCT_FILES_BUCKET = "m61-product-files";

function formatCategory(value) {
  const labels = {
    utility: "Utility",
    gaming: "Gaming",
    development: "Development",
    ugc: "UGC",
    universal_game: "Universal Game",
    education: "Education",
    other: "Lainnya"
  };
  return labels[value] || "Lainnya";
}

function formatPrice(product) {
  if (product.access_type === "free") return "GRATIS";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(product.price_idr);
}

function showState(message) {
  state.hidden = false;
  state.textContent = message;
  panel.hidden = true;
}

async function loadDetail() {
  const slug = new URLSearchParams(window.location.search).get("slug");
  if (!slug || slug.length > 120) {
    showState("Produk tidak ditemukan. Silakan kembali ke katalog.");
    return;
  }

  try {
    const { data: product, error } = await supabase
      .from("products")
      .select("id, slug, title, description, short_description, category, access_type, price_idr, status")
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();

    if (error) throw error;
    if (!product) {
      showState("Produk tidak ditemukan atau belum dipublikasikan.");
      return;
    }

    document.title = product.title + " — M61 Hub";
    document.getElementById("productCategory").textContent = formatCategory(product.category);
    document.getElementById("productAccess").textContent =
      product.access_type === "free" ? "Free product" : "Premium product";
    document.getElementById("productTitle").textContent = product.title;
    document.getElementById("productDescription").textContent =
      product.description || product.short_description || "Belum ada deskripsi.";
    const price = document.getElementById("productPrice");
    price.textContent = formatPrice(product);
    price.className = "price " + (product.access_type === "free" ? "free" : "premium");

    accessArea.replaceChildren();
    await renderFavoriteButton(product);

    if (product.access_type === "premium") {
      await loadPremiumAccess(product);
    } else {
      await loadFreeDelivery(product.id);
    }

    await loadProductFeedback(product);
    state.hidden = true;
    panel.hidden = false;
  } catch (error) {
    console.error("Product detail load failed:", error);
    showState("Detail produk gagal dimuat. Pastikan SQL katalog dan kebijakan database sudah dijalankan.");
  }
}

async function renderFavoriteButton(product) {
  const { data: authData } = await supabase.auth.getUser();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button";
  button.textContent = "♡ Simpan ke Wishlist";
  button.addEventListener("click", async () => {
    const user = authData?.user;
    if (!user) {
      window.location.href = "./login.html?redirect=" + encodeURIComponent("./product.html?slug=" + product.slug);
      return;
    }
    button.disabled = true;
    const { data: existing, error: findError } = await supabase
      .from("wishlist_items").select("id").eq("product_id", product.id).maybeSingle();
    if (findError) {
      button.textContent = "Wishlist belum siap";
      button.disabled = false;
      return;
    }
    if (existing) {
      const { error } = await supabase.from("wishlist_items").delete().eq("id", existing.id);
      button.textContent = error ? "Gagal menghapus" : "♡ Simpan ke Wishlist";
    } else {
      const { error } = await supabase.from("wishlist_items").insert({ product_id: product.id });
      button.textContent = error ? "Gagal menyimpan" : "♥ Tersimpan di Wishlist";
    }
    button.disabled = false;
  });
  accessArea.append(button);
}

async function loadPremiumAccess(product) {
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    const { data: entitlement, error } = await supabase
      .from("product_entitlements")
      .select("id,expires_at")
      .eq("product_id", product.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    const entitlementActive = entitlement && (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now());
    if (entitlementActive) {
      const notice = document.createElement("div");
      notice.className = "notice";
      notice.textContent = "Akses premium aktif untuk akun " + user.email + ". Konten produk tersedia di bawah ini.";
      accessArea.append(notice);
      await loadFreeDelivery(product.id);
      return;
    }
  }

  const notice = document.createElement("div");
  notice.className = "notice";
  notice.textContent = "Pilih Tambah ke Keranjang untuk membeli beberapa produk sekaligus, atau Beli Sekarang untuk langsung membuat pesanan produk ini. Pembayaran tetap dikonfirmasi manual oleh admin.";

  const actions = document.createElement("div");
  actions.style.display = "flex";
  actions.style.flexWrap = "wrap";
  actions.style.gap = "10px";

  const addToCart = document.createElement("button");
  addToCart.type = "button";
  addToCart.className = "button";
  addToCart.textContent = "Tambah ke Keranjang";

  const buyNow = document.createElement("button");
  buyNow.type = "button";
  buyNow.className = "button";
  buyNow.textContent = "Beli Sekarang";

  const feedback = document.createElement("p");
  feedback.className = "description";
  feedback.style.marginTop = "12px";

  addToCart.addEventListener("click", () => {
    const key = "m61hub_cart_v1";
    let ids = [];
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(saved)) ids = [...new Set(saved.filter(id => typeof id === "string"))];
    } catch {}
    if (ids.includes(product.id)) {
      feedback.textContent = "Produk ini sudah ada di keranjang.";
      return;
    }
    if (ids.length >= 20) {
      feedback.textContent = "Keranjang maksimal 20 produk.";
      return;
    }
    ids.push(product.id);
    localStorage.setItem(key, JSON.stringify(ids));
    feedback.textContent = "Produk berhasil ditambahkan ke keranjang.";
    const cartLink = document.createElement("a");
    cartLink.className = "button";
    cartLink.href = "./cart.html";
    cartLink.textContent = "Lihat Keranjang";
    if (!accessArea.querySelector('a[href="./cart.html"]')) accessArea.append(cartLink);
  });

  buyNow.addEventListener("click", async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) {
      feedback.textContent = "Gagal memeriksa login: " + authError.message;
      return;
    }
    const user = authData?.user;
    if (!user) {
      const redirect = "./product.html?slug=" + encodeURIComponent(product.slug);
      window.location.href = "./login.html?redirect=" + encodeURIComponent(redirect);
      return;
    }

    buyNow.disabled = true;
    addToCart.disabled = true;
    buyNow.textContent = "Membuat pesanan...";
    feedback.textContent = "Menyiapkan checkout langsung...";
    const { data, error } = await supabase.rpc("create_premium_cart_orders", {
      p_product_ids: [product.id]
    });
    if (error) {
      feedback.textContent = "Checkout gagal: " + error.message;
      buyNow.disabled = false;
      addToCart.disabled = false;
      buyNow.textContent = "Beli Sekarang";
      return;
    }

    const money = value => new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0
    }).format(value);
    const message = [
      "Halo Admin M61 Hub, saya ingin konfirmasi pembayaran untuk pembelian langsung.",
      "Email akun: " + user.email,
      "Produk: " + product.title,
      "Checkout Group ID: " + data.cart_group_id,
      "Order IDs: " + (data.order_ids || []).join(", "),
      "Total: " + money(data.total_idr),
      "Mohon arahan pembayaran. Terima kasih."
    ].join("\n");

    feedback.textContent = "Pesanan berhasil dibuat. Mengarahkan ke WhatsApp untuk konfirmasi pembayaran...";
    window.location.href = "https://wa.me/6289602544785?text=" + encodeURIComponent(message);
  });

  actions.append(addToCart, buyNow);
  accessArea.append(notice, actions, feedback);
}

async function loadFreeDelivery(productId) {
  const section = document.createElement("section");
  section.className = "delivery";
  const heading = document.createElement("h2");
  heading.textContent = "Script / File Produk";
  section.append(heading);

  let hasAsset = false;
  let scriptText = "";

  const { data, error } = await supabase
    .from("product_deliveries")
    .select("content")
    .eq("product_id", productId)
    .maybeSingle();

  if (!error && data?.content) {
    scriptText = data.content;
    hasAsset = true;
  }

  const { data: files, error: filesError } = await supabase.storage
    .from(PRODUCT_FILES_BUCKET)
    .list(productId, { limit: 20 });

  if (!filesError && files?.length) {
    const packageFile = files.find(file => /^package\.(lua|zip)$/i.test(file.name));
    if (packageFile) {
      hasAsset = true;
      const path = productId + "/" + packageFile.name;
      const { data: signed, error: signedError } = await supabase.storage
        .from(PRODUCT_FILES_BUCKET)
        .createSignedUrl(path, 10 * 60, { download: packageFile.name });

      if (!signedError && signed?.signedUrl) {
        const download = document.createElement("a");
        download.className = "button";
        download.href = signed.signedUrl;
        download.target = "_blank";
        download.rel = "noopener noreferrer";
        download.textContent = "Unduh " + packageFile.name;
        section.append(download);
        const hint = document.createElement("p");
        hint.className = "description";
        hint.textContent = "Unduhan langsung. Tautan berlaku selama 10 menit.";
        section.append(hint);
      }

      if (/\.lua$/i.test(packageFile.name)) {
        const copyFile = document.createElement("button");
        copyFile.type = "button";
        copyFile.className = "button";
        copyFile.textContent = "Salin isi file Lua";
        copyFile.addEventListener("click", async () => {
          copyFile.disabled = true;
          copyFile.textContent = "Membaca file...";
          try {
            const { data: blob, error: blobError } = await supabase.storage
              .from(PRODUCT_FILES_BUCKET)
              .download(path);
            if (blobError) throw blobError;
            await navigator.clipboard.writeText(await blob.text());
            copyFile.textContent = "Berhasil disalin";
          } catch (copyError) {
            copyFile.textContent = "Gagal menyalin — gunakan Unduh";
            console.error("Lua copy failed:", copyError);
          } finally {
            copyFile.disabled = false;
            window.setTimeout(() => { copyFile.textContent = "Salin isi file Lua"; }, 2500);
          }
        });
        section.append(copyFile);
      }
    }
  }

  if (scriptText) {
    const details = document.createElement("details");
    details.style.marginTop = "14px";
    const summary = document.createElement("summary");
    summary.textContent = "Lihat script (opsional)";
    summary.style.cursor = "pointer";
    const code = document.createElement("pre");
    code.className = "code";
    code.textContent = scriptText;
    details.append(summary, code);
    section.append(details);

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "button";
    copy.textContent = "Salin script";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(scriptText);
        copy.textContent = "Berhasil disalin";
      } catch {
        copy.textContent = "Gagal menyalin — pilih teks pada pratinjau";
      }
      window.setTimeout(() => { copy.textContent = "Salin script"; }, 2200);
    });
    section.append(copy);
  }

  if (!hasAsset) {
    const notice = document.createElement("div");
    notice.className = "notice";
    notice.textContent = error
      ? "Konten produk belum dapat dimuat. Periksa kebijakan akses database."
      : "File atau script produk belum diunggah oleh admin.";
    section.append(notice);
  }

  accessArea.append(section);
}


function makeFeedbackNode(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function formatFeedbackDate(value) {
  return new Date(value).toLocaleDateString("id-ID", { dateStyle: "medium" });
}

async function loadProductFeedback(product) {
  const summary = document.getElementById("reviewsSummary");
  const reviewList = document.getElementById("reviewsList");
  const reviewFormArea = document.getElementById("reviewFormArea");
  const issueFormArea = document.getElementById("issueFormArea");
  reviewFormArea.replaceChildren();
  issueFormArea.replaceChildren();

  const { data: reviews, error: reviewError } = await supabase
    .from("product_reviews")
    .select("id,user_id,rating,comment,admin_reply,replied_at,created_at")
    .eq("product_id", product.id)
    .order("created_at", { ascending: false });

  if (reviewError) {
    summary.textContent = "Ulasan belum dapat dimuat. Pastikan migrasi feedback sudah dijalankan.";
  } else {
    const rows = reviews || [];
    const average = rows.length
      ? rows.reduce((total, review) => total + review.rating, 0) / rows.length
      : 0;
    summary.textContent = rows.length
      ? "★ " + average.toFixed(1) + " dari 5 · " + rows.length + " ulasan pembeli"
      : "Belum ada ulasan untuk produk ini.";
    reviewList.replaceChildren();
    for (const review of rows) {
      const card = makeFeedbackNode("article", "feedback-card");
      const stars = makeFeedbackNode("div", "stars", "★".repeat(review.rating) + "☆".repeat(5 - review.rating));
      const date = makeFeedbackNode("div", "feedback-note", "Pembeli terverifikasi · " + formatFeedbackDate(review.created_at));
      const comment = makeFeedbackNode("p", "description", review.comment || "Tanpa komentar.");
      card.append(stars, date, comment);
      if (review.admin_reply) {
        const reply = makeFeedbackNode("div", "feedback-reply");
        const replyTitle = makeFeedbackNode("strong", "", "Balasan M61 Hub");
        const replyText = makeFeedbackNode("div", "", review.admin_reply);
        reply.append(replyTitle, replyText);
        card.append(reply);
      }
      reviewList.append(card);
    }
  }

  const { data: authData } = await supabase.auth.getUser();
  const user = authData?.user || null;
  if (!user) {
    const login = makeFeedbackNode("a", "button", "Login untuk memberi ulasan atau melaporkan bug");
    login.href = "./login.html";
    reviewFormArea.append(login);
    const issueLogin = makeFeedbackNode("a", "button", "Login untuk melaporkan masalah");
    issueLogin.href = "./login.html";
    issueFormArea.append(issueLogin);
    return;
  }

  const { data: entitlement, error: entitlementError } = await supabase
    .from("product_entitlements")
    .select("id,expires_at")
    .eq("product_id", product.id)
    .eq("user_id", user.id)
    .maybeSingle();

  const entitlementActive = entitlement &&
    (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now());

  const { data: approvedOrder, error: purchaseError } = await supabase
    .from("orders")
    .select("id")
    .eq("product_id", product.id)
    .eq("user_id", user.id)
    .eq("status", "approved")
    .limit(1)
    .maybeSingle();

  if (entitlementError || purchaseError) {
    reviewFormArea.append(makeFeedbackNode("p", "feedback-note", "Status akses belum dapat diverifikasi."));
  } else if (!entitlementActive || !approvedOrder) {
    reviewFormArea.append(makeFeedbackNode("p", "feedback-note", "Ulasan dan edit ulasan hanya tersedia selama akses produk premium masih aktif."));
  } else {
    const { data: existingReview, error: ownReviewError } = await supabase
      .from("product_reviews")
      .select("id,rating,comment")
      .eq("product_id", product.id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (ownReviewError) {
      reviewFormArea.append(makeFeedbackNode("p", "feedback-note", "Formulir ulasan belum dapat dimuat."));
    } else {
      const form = makeFeedbackNode("form", "feedback-form");
      const ratingLabel = makeFeedbackNode("label", "", "Rating bintang");
      ratingLabel.htmlFor = "reviewRating";
      const rating = makeFeedbackNode("select");
      rating.id = "reviewRating";
      rating.required = true;
      for (let value = 5; value >= 1; value--) {
        const option = makeFeedbackNode("option", "", value + " bintang");
        option.value = String(value);
        rating.append(option);
      }
      const commentLabel = makeFeedbackNode("label", "", "Ulasan");
      commentLabel.htmlFor = "reviewComment";
      const comment = makeFeedbackNode("textarea");
      comment.id = "reviewComment";
      comment.maxLength = 1200;
      comment.minLength = 3;
      comment.placeholder = "Ceritakan pengalaman menggunakan produk ini...";
      comment.required = true;
      const submit = makeFeedbackNode("button", "button", existingReview ? "Simpan perubahan" : "Kirim ulasan");
      submit.type = "submit";
      const status = makeFeedbackNode("p", "feedback-note", existingReview ? "Kamu dapat memperbarui rating dan ulasan selama akses masih aktif." : "");
      if (existingReview) {
        rating.value = String(existingReview.rating);
        comment.value = existingReview.comment || "";
      }
      form.append(ratingLabel, rating, commentLabel, comment, submit, status);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (comment.value.trim().length < 3) {
          status.textContent = "Ulasan minimal 3 karakter.";
          return;
        }
        submit.disabled = true;
        status.textContent = existingReview ? "Menyimpan perubahan..." : "Mengirim ulasan...";
        let result;
        if (existingReview) {
          result = await supabase.rpc("update_own_product_review", {
            p_review_id: existingReview.id,
            p_rating: Number(rating.value),
            p_comment: comment.value.trim()
          });
        } else {
          result = await supabase.from("product_reviews").insert({
            product_id: product.id,
            rating: Number(rating.value),
            comment: comment.value.trim()
          });
        }
        if (result.error) {
          status.textContent = "Ulasan gagal disimpan: " + result.error.message;
          submit.disabled = false;
          return;
        }
        status.textContent = "Ulasan berhasil disimpan.";
        await loadProductFeedback(product);
      });
      reviewFormArea.append(form);
    }
  }

  const myReports = makeFeedbackNode("div", "");
  myReports.style.display = "grid";
  myReports.style.gap = "10px";
  myReports.style.marginTop = "14px";
  const myReportsTitle = makeFeedbackNode("h3", "", "Status laporan saya");
  myReportsTitle.style.fontSize = "14px";
  const myReportsMessage = makeFeedbackNode("p", "feedback-note", "Memuat status laporan...");
  myReports.append(myReportsTitle, myReportsMessage);
  issueFormArea.append(myReports);

  async function loadMyIssueReports() {
    const { data: reports, error } = await supabase
      .from("issue_reports")
      .select("id,title,status,admin_reply,created_at")
      .eq("product_id", product.id)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) {
      myReportsMessage.textContent = "Status laporan belum dapat dimuat.";
      return;
    }
    myReports.replaceChildren(myReportsTitle);
    if (!reports?.length) {
      myReportsMessage.textContent = "Belum ada laporan untuk produk ini.";
      myReports.append(myReportsMessage);
      return;
    }
    for (const report of reports) {
      const card = makeFeedbackNode("article", "feedback-card");
      const title = makeFeedbackNode("strong", "", report.title);
      const statusText = report.status === "resolved" ? "Selesai" : report.status === "in_progress" ? "Sedang diperiksa" : "Menunggu admin";
      const status = makeFeedbackNode("div", "feedback-note", statusText + " · " + formatFeedbackDate(report.created_at));
      card.append(title, status);
      if (report.admin_reply) {
        const reply = makeFeedbackNode("div", "feedback-reply");
        reply.append(makeFeedbackNode("strong", "", "Balasan admin"), makeFeedbackNode("div", "", report.admin_reply));
        card.append(reply);
      }
      myReports.append(card);
    }
  }

  await loadMyIssueReports();

  const issueForm = makeFeedbackNode("form", "feedback-form");
  const typeLabel = makeFeedbackNode("label", "", "Jenis laporan");
  typeLabel.htmlFor = "issueCategory";
  const category = makeFeedbackNode("select");
  category.id = "issueCategory";
  for (const [value, label] of [["bug","Bug / error"],["script","Script tidak berjalan"],["download","Masalah download"],["other","Lainnya"]]) {
    const option = makeFeedbackNode("option", "", label);
    option.value = value;
    category.append(option);
  }
  const titleLabel = makeFeedbackNode("label", "", "Judul masalah");
  titleLabel.htmlFor = "issueTitle";
  const title = makeFeedbackNode("input");
  title.id = "issueTitle";
  title.maxLength = 120;
  title.required = true;
  title.placeholder = "Contoh: Script berhenti saat dijalankan";
  const detailLabel = makeFeedbackNode("label", "", "Detail masalah");
  detailLabel.htmlFor = "issueDescription";
  const description = makeFeedbackNode("textarea");
  description.id = "issueDescription";
  description.maxLength = 3000;
  description.required = true;
  description.placeholder = "Tuliskan langkah yang dilakukan dan pesan error yang muncul. Jangan sertakan password atau token.";
  const submitIssue = makeFeedbackNode("button", "button", "Kirim laporan");
  submitIssue.type = "submit";
  const issueStatus = makeFeedbackNode("p", "feedback-note", "");
  issueForm.append(typeLabel, category, titleLabel, title, detailLabel, description, submitIssue, issueStatus);
  issueForm.addEventListener("submit", async event => {
    event.preventDefault();
    submitIssue.disabled = true;
    issueStatus.textContent = "Mengirim laporan...";
    const { error } = await supabase.from("issue_reports").insert({
      product_id: product.id,
      category: category.value,
      title: title.value.trim(),
      description: description.value.trim()
    });
    if (error) {
      issueStatus.textContent = "Laporan gagal dikirim: " + error.message;
      submitIssue.disabled = false;
      return;
    }
    issueStatus.textContent = "Laporan berhasil dikirim. Admin akan memeriksanya.";
    issueForm.reset();
    await loadMyIssueReports();
  });
  issueFormArea.append(issueForm);
}


loadDetail();
