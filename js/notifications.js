import { supabase } from "./supabase.js";

const summary = document.getElementById("notificationSummary");
const list = document.getElementById("notificationList");
const markAllButton = document.getElementById("markAllRead");
const refreshButton = document.getElementById("refreshNotifications");

function el(tag, className, value) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (value !== undefined) item.textContent = value;
  return item;
}

async function loadNotifications() {
  summary.textContent = "Memuat notifikasi...";
  list.replaceChildren();
  const {data:{user},error:authError} = await supabase.auth.getUser();
  if (authError || !user) {
    summary.textContent = "Login diperlukan untuk melihat notifikasi.";
    const login = el("a","btn","Login");
    login.href = "./login.html";
    summary.append(login);
    return;
  }

  const {error:expiryError} = await supabase.rpc("create_access_expiry_notifications");
  if (expiryError) console.warn("Expiry notification check failed:",expiryError.message);

  const {data,error} = await supabase.from("notifications")
    .select("id,notification_type,title,message,link,created_at,read_at")
    .order("created_at",{ascending:false})
    .limit(100);
  if (error) {
    summary.textContent = "Notifikasi gagal dimuat: " + error.message;
    return;
  }

  const notifications = data || [];
  const unread = notifications.filter(item=>!item.read_at).length;
  summary.textContent = notifications.length
    ? notifications.length + " notifikasi · " + unread + " belum dibaca."
    : "Belum ada notifikasi. Update pesanan dan pengingat masa akses akan muncul di sini.";

  for (const item of notifications) {
    const card = el("article","notice" + (item.read_at ? "" : " unread"));
    card.append(el("h2","",item.title));
    card.append(el("p","",item.message));
    card.append(el("small","",new Date(item.created_at).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}) + (item.read_at ? " · Sudah dibaca" : " · Belum dibaca")));
    const actions = el("div","");
    if (!item.read_at) {
      const read = el("button","btn","Tandai dibaca");
      read.type = "button";
      read.addEventListener("click",async()=>{
        read.disabled = true;
        const {error:updateError} = await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",item.id);
        if (updateError) { read.disabled=false; read.textContent="Gagal — coba lagi"; return; }
        await loadNotifications();
      });
      actions.append(read);
    }
    const open = el("a","btn","Buka My Library");
    open.href = "./library.html";
    actions.append(open);
    card.append(actions);
    list.append(card);
  }
}

markAllButton.addEventListener("click",async()=>{
  markAllButton.disabled=true;
  const {data:{user}}=await supabase.auth.getUser();
  if (user) {
    const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("user_id",user.id).is("read_at",null);
    if (error) summary.textContent="Gagal menandai notifikasi: "+error.message;
  }
  markAllButton.disabled=false;
  await loadNotifications();
});
refreshButton.addEventListener("click",loadNotifications);
loadNotifications().catch(error=>{
  console.error("Notification load failed:",error);
  summary.textContent="Terjadi kesalahan saat memuat notifikasi.";
});


// Live updates for this user's notification inbox.
const {data:{user:liveUser}} = await supabase.auth.getUser();
if (liveUser) {
  const notificationChannel = supabase.channel("user-notifications:"+liveUser.id)
    .on("postgres_changes",{event:"*",schema:"public",table:"notifications",filter:"user_id=eq."+liveUser.id},()=>loadNotifications())
    .subscribe(status=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")console.warn("Notification realtime:",status)});
  window.addEventListener("beforeunload",()=>supabase.removeChannel(notificationChannel));
}
