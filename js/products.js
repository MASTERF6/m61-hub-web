import { supabase } from "./supabase.js";

const grid = document.getElementById("productGrid");
const state = document.getElementById("catalogState");
const search = document.getElementById("search");
const typeFilter = document.getElementById("type");
const categoryFilter = document.getElementById("category");
const typeChips = [...document.querySelectorAll("[data-type-chip]")];

let products = [];
let chipType = "all";

const quickView = document.getElementById("quickView");
const quickViewClose = document.getElementById("quickViewClose");
const quickViewVisual = document.getElementById("quickViewVisual");
const quickViewMeta = document.getElementById("quickViewMeta");
const quickViewTitle = document.getElementById("quickViewTitle");
const quickViewShort = document.getElementById("quickViewShort");
const quickViewDescription = document.getElementById("quickViewDescription");
const quickViewPrice = document.getElementById("quickViewPrice");
const quickViewFullLink = document.getElementById("quickViewFullLink");

function openQuickView(product) {
  quickViewMeta.textContent = formatCategory(product.category) + " · " +
    (product.access_type === "free" ? "Free access" : "Paid access");
  quickViewTitle.textContent = product.title || "Produk M61 Hub";
  quickViewShort.textContent = product.short_description || "";
  quickViewDescription.textContent = product.description || product.short_description || "Belum ada deskripsi untuk produk ini.";
  const descriptionDetails = quickViewDescription.closest("details");
  descriptionDetails.open = false;
  descriptionDetails.hidden = !product.description || product.description === product.short_description;
  const quickViewLinks = document.getElementById("quickViewLinks");
  quickViewLinks.replaceChildren();
  for (const [label, url] of [["Buka Game", product.game_url], ["Lihat Item", product.item_url]]) {
    if (!url) continue;
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = label;
    link.className = "quick-view-extra-link";
    quickViewLinks.append(link);
  }
  const showcase = document.getElementById("quickViewShowcase");
  const showcaseVideo = document.getElementById("quickViewShowcaseVideo");
  if (product.showcase_video_url) {
    showcase.hidden = false;
    showcaseVideo.src = product.showcase_video_url;
    showcaseVideo.load();
  } else {
    showcase.hidden = true;
    showcaseVideo.pause();
    showcaseVideo.removeAttribute("src");
    showcaseVideo.load();
  }
  quickViewPrice.textContent = formatPrice(product);
  quickViewPrice.className = "quick-view-price " + (product.access_type === "free" ? "free" : "premium");
  quickViewFullLink.href = "./product.html?slug=" + encodeURIComponent(product.slug);
  quickViewVisual.replaceChildren();
  const coverUrl = safeCoverUrl(product.cover_url);
  if (coverUrl) {
    const image = document.createElement("img");
    image.src = coverUrl;
    image.alt = "Gambar " + (product.title || "produk");
    image.referrerPolicy = "no-referrer";
    quickViewVisual.append(image);
  } else {
    const mark = document.createElement("span");
    mark.className = "quick-view-mark";
    mark.textContent = "M61";
    quickViewVisual.append(mark);
  }
  quickView.hidden = false;
  quickView.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  quickViewClose.focus();
}

function closeQuickView() {
  quickView.hidden = true;
  quickView.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

quickViewClose.addEventListener("click", closeQuickView);
quickView.addEventListener("click", event => {
  if (event.target === quickView) closeQuickView();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !quickView.hidden) closeQuickView();
});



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
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", "Lihat detail produk " + (product.title || "M61 Hub"));

  const cover = document.createElement("div");
  cover.className = "cover";
  const coverUrl = safeCoverUrl(product.cover_url);

  if (coverUrl) {
    const image = document.createElement("img");
    image.src = coverUrl;
    image.alt = product.title ? "Gambar " + product.title : "Gambar produk";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    cover.append(image);
  } else {
    const mark = document.createElement("span");
    mark.className = "cover-mark";
    mark.textContent = "M61";
    cover.append(mark);
  }

  const info = document.createElement("div");
  info.className = "card-info";

  const meta = document.createElement("div");
  meta.className = "card-meta";
  meta.textContent = formatCategory(product.category) + " · " +
    (product.access_type === "free" ? "Gratis" : "Premium");

  const title = document.createElement("h2");
  title.textContent = product.title || "Produk M61 Hub";

  const description = document.createElement("p");
  description.textContent = product.short_description || "Belum ada deskripsi singkat.";

  const bottom = document.createElement("div");
  bottom.className = "card-bottom";

  const price = document.createElement("span");
  price.className = "card-price";
  price.textContent = formatPrice(product);

  const openLabel = document.createElement("span");
  openLabel.className = "card-open";
  openLabel.textContent = "Lihat produk →";

  bottom.append(price, openLabel);
  info.append(meta, title, description, bottom);
  card.append(cover, info);

  const showDetails = () => openQuickView(product);
  card.addEventListener("click", showDetails);
  card.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      showDetails();
    }
  });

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
      .select("id, slug, title, short_description, description, category, access_type, price_idr, cover_url, game_url, item_url, showcase_video_url, created_at")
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
