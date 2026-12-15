import { supabase } from "./supabase.js";

const link=document.querySelector("[data-notification-link]");
async function start(){
  if(!link)return;
  const {data:{user},error:authError}=await supabase.auth.getUser();
  if(authError||!user)return;
  let badge=link.querySelector("[data-live-notification-count]");
  if(!badge){badge=document.createElement("span");badge.dataset.liveNotificationCount="true";badge.style.cssText="display:inline-grid;place-items:center;min-width:18px;height:18px;margin-left:6px;padding:0 5px;border-radius:99px;background:#7659df;color:white;font-size:10px;font-weight:800";link.append(badge)}
  async function refresh(){
    const {count,error}=await supabase.from("notifications").select("id",{count:"exact",head:true}).is("read_at",null);
    if(error){console.warn("Notification badge unavailable:",error.message);return}
    badge.textContent=count>99?"99+":String(count||0);
    badge.hidden=!count;
  }
  await refresh();
  const channel=supabase.channel("notification-badge:"+user.id)
    .on("postgres_changes",{event:"*",schema:"public",table:"notifications",filter:"user_id=eq."+user.id},refresh)
    .subscribe(status=>{if(status==="CHANNEL_ERROR"||status==="TIMED_OUT")console.warn("Notification badge realtime:",status)});
  window.addEventListener("beforeunload",()=>supabase.removeChannel(channel));
}
start().catch(e=>console.warn("Notification badge init:",e));
