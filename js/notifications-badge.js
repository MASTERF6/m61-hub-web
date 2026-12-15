import { supabase } from "./supabase.js";

async function updateNotificationBadge() {
  const link = document.querySelector("[data-notification-link]");
  if (!link) return;
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) return;
  const {count,error} = await supabase.from("notifications")
    .select("id",{count:"exact",head:true})
    .is("read_at",null);
  if (error) {
    console.warn("Notification badge unavailable:",error.message);
    return;
  }
  const countNode = document.createElement("span");
  countNode.textContent = count > 99 ? "99+" : String(count || 0);
  countNode.style.cssText = "display:inline-grid;place-items:center;min-width:18px;height:18px;margin-left:6px;padding:0 5px;border-radius:99px;background:#7659df;color:white;font-size:10px;font-weight:800";
  if (count > 0) link.append(countNode);
}
updateNotificationBadge();
