import { supabase } from "./supabase.js";

const state = document.getElementById("wishlistState");
const grid = document.getElementById("wishlistItems");

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function formatPrice(product) {
  if (product.access_type === "free") return "GRATIS";
  return new Intl.NumberFormat("id-ID", {style:"currency",currency:"IDR",maximumFractionDigits:0}).format(product.price_idr);
}

async function loadWishlist() {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    state.replaceChildren(node("p","", "Login diperlukan untuk melihat Wishlist."));
    const login = node("a","btn","Login");
    login.href = "./login.html?redirect=" + encodeURIComponent("./wishlist.html");
    state.append(login);
    return;
  }

  const { data, error } = await supabase
    .from("wishlist_items")
    .select("id,created_at,products(id,slug,title,short_description,access_type,price_idr,cover_url,status)")
    .order("created_at", {ascending:false});

  if (error) {
    state.textContent = "Wishlist belum dapat dimuat. Pastikan migrasi Wishlist sudah dijalankan. " + error.message;
    return;
  }

  const rows = (data || []).filter(row => row.products && row.products.status === "published");
  grid.replaceChildren();
  if (!rows.length) {
    state.textContent = "Wishlist kamu masih kosong. Buka katalog produk dan tekan ♡ Favorit pada produk yang disukai.";
    state.hidden = false;
    grid.hidden = true;
    return;
  }

  state.hidden = true;
  grid.hidden = false;
  for (const row of rows) {
    const product = row.products;
    const card = node("article","item");
    const cover = node("div","cover");
    if (product.cover_url && /^https:\/\//i.test(product.cover_url)) {
      const image = node("img");
      image.src = product.cover_url;
      image.alt = "";
      image.loading = "lazy";
      cover.append(image);
    } else cover.textContent = "M61";
    const body = node("div","body");
    body.append(node("h2","",product.title));
    body.append(node("p","muted",product.short_description || "Produk digital M61 Hub."));
    body.append(node("div","price",formatPrice(product)));
    const actions = node("div","actions");
    const detail = node("a","btn","Lihat Detail");
    detail.href = "./product.html?slug=" + encodeURIComponent(product.slug);
    const remove = node("button","btn remove","Hapus");
    remove.type = "button";
    remove.addEventListener("click",async()=>{
      remove.disabled = true;
      const {error:deleteError} = await supabase.from("wishlist_items").delete().eq("id",row.id);
      if (deleteError) {
        state.textContent = "Gagal menghapus favorit: " + deleteError.message;
        state.hidden = false;
        remove.disabled = false;
      } else {
        card.remove();
        if (!grid.children.length) {
          state.textContent = "Wishlist kamu masih kosong. Buka katalog produk dan tekan ♡ Favorit pada produk yang disukai.";
          state.hidden = false;
          grid.hidden = true;
        }
      }
    });
    actions.append(detail,remove);
    body.append(actions);
    card.append(cover,body);
    grid.append(card);
  }
}

loadWishlist();
