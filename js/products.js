import { supabase } from "./supabase.js";

const grid = document.getElementById("productGrid");
const state = document.getElementById("catalogState");
const search = document.getElementById("search");
const typeFilter = document.getElementById("type");
const categoryFilter = document.getElementById("category");
const typeChips = [...document.querySelectorAll("[data-type-chip]")];

let products = [];
let chipType = "all";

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
  return labels[value] || value || "Lainnya";
}

function formatPrice(product) {
  if (product.access_type === "free") return "GRATIS";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(product.price_idr);
}

function safeCoverUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function createProductCard(product) {
  const card = document.createElement("article");
  card.className = "card";

  const cover = document.createElement("div");
  cover.className = "cover";
  const coverUrl = safeCoverUrl(product.cover_url);

  if (coverUrl) {
    const image = document.createElement("img");
    image.src = coverUrl;
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    cover.append(image);
  } else {
    const mark = document.createElement("span");
    mark.className = "cover-mark";
    mark.textContent = "M61";
    cover.append(mark);
  }

  const body = document.createElement("div");
  body.className = "body";

  const meta = document.createElement("div");
  meta.className = "meta";
  const category = document.createElement("span");
  category.textContent = formatCategory(product.category);
  const access = document.createElement("span");
  access.textContent = product.access_type === "free" ? "Free access" : "Paid access";
  meta.append(category, access);

  const title = document.createElement("h2");
  title.textContent = product.title;

  const description = document.createElement("p");
  description.textContent = product.short_description || "Belum ada deskripsi singkat.";

  const bottom = document.createElement("div");
  bottom.className = "bottom";
  const price = document.createElement("span");
  price.className = "price " + (product.access_type === "free" ? "free" : "premium");
  price.textContent = formatPrice(product);
  const tag = document.createElement("span");
  tag.className = "tag";
  const detail = document.createElement("a");
  detail.className = "tag";
  detail.href = "./product.html?slug=" + encodeURIComponent(product.slug);
  detail.textContent = "LIHAT DETAIL";
  const favorite = document.createElement("button");
  favorite.type = "button";
  favorite.className = "tag";
  favorite.textContent = "♡ Favorit";
  favorite.style.cursor = "pointer";
  favorite.addEventListener("click", async () => {
    favorite.disabled = true;
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user) {
      window.location.href = "./login.html?redirect=" + encodeURIComponent("./products.html");
      favorite.disabled = false;
      return;
    }
    const { data: existing, error: findError } = await supabase
      .from("wishlist_items").select("id").eq("product_id", product.id).maybeSingle();
    if (findError) {
      alert("Wishlist belum siap. Pastikan migrasi Wishlist sudah dijalankan.");
      favorite.disabled = false;
      return;
    }
    if (existing) {
      const { error } = await supabase.from("wishlist_items").delete().eq("id", existing.id);
      if (!error) favorite.textContent = "♡ Favorit";
      else alert("Gagal menghapus favorit: " + error.message);
    } else {
      const { error } = await supabase.from("wishlist_items").insert({ product_id: product.id });
      if (!error) favorite.textContent = "♥ Tersimpan";
      else alert("Gagal menyimpan favorit: " + error.message);
    }
    favorite.disabled = false;
  });
  bottom.append(price, detail);
  const favoriteRow = document.createElement("div");
  favoriteRow.style.marginTop = "10px";
  favoriteRow.append(favorite);

  body.append(meta, title, description, bottom, favoriteRow);
  card.append(cover, body);
  return card;
}

function render() {
  const keyword = search.value.trim().toLocaleLowerCase("id-ID");
  const selectedType = typeFilter.value === "all" ? chipType : typeFilter.value;
  const selectedCategory = categoryFilter.value;

  const filtered = products.filter((product) => {
    const text = [product.title, product.short_description, product.description, product.category]
      .join(" ").toLocaleLowerCase("id-ID");
    return text.includes(keyword)
      && (selectedType === "all" || product.access_type === selectedType)
      && (selectedCategory === "all" || product.category === selectedCategory);
  });

  grid.replaceChildren(...filtered.map(createProductCard));
  grid.hidden = filtered.length === 0;
  state.hidden = filtered.length > 0;
  if (!filtered.length) {
    state.textContent = products.length
      ? "Tidak ada produk yang cocok dengan filter ini."
      : "Belum ada produk yang dipublikasikan. Silakan kembali lagi nanti.";
  }
}

async function loadProducts() {
  try {
    const { data, error } = await supabase
      .from("products")
      .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, created_at")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (error) throw error;
    products = data || [];
    render();
  } catch (error) {
    console.error("Catalog load failed:", error);
    state.hidden = false;
    state.textContent = "Katalog belum siap. Pastikan database marketplace sudah dipasang melalui Supabase SQL Editor. Jika sudah, periksa kembali kebijakan akses tabel products.";
    grid.hidden = true;
  }
}

search.addEventListener("input", render);
typeFilter.addEventListener("change", () => {
  chipType = "all";
  typeChips.forEach((chip) => chip.classList.toggle("active", chip.dataset.typeChip === "all"));
  render();
});
categoryFilter.addEventListener("change", render);
typeChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    chipType = chip.dataset.typeChip;
    typeFilter.value = "all";
    typeChips.forEach((item) => item.classList.toggle("active", item === chip));
    render();
  });
});

loadProducts();
let catalogRefreshing=false;
const refreshCatalog=async()=>{if(catalogRefreshing||document.visibilityState==="hidden")return;catalogRefreshing=true;try{await loadProducts()}finally{catalogRefreshing=false}};
const catalogChannel=supabase.channel("catalog-live")
  .on("postgres_changes",{event:"*",schema:"public",table:"products",filter:"status=eq.published"},refreshCatalog)
  .subscribe(status=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")console.warn("Catalog Realtime:",status);if(status==="SUBSCRIBED")refreshCatalog()});
const catalogPoll=window.setInterval(refreshCatalog,15000);
const onCatalogVisible=()=>{if(document.visibilityState==="visible")refreshCatalog()};
document.addEventListener("visibilitychange",onCatalogVisible);
window.addEventListener("beforeunload",()=>{window.clearInterval(catalogPoll);document.removeEventListener("visibilitychange",onCatalogVisible);supabase.removeChannel(catalogChannel)});
