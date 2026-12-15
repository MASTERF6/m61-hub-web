import { supabase } from "./supabase.js";

const profileForm = document.getElementById("customerProfileForm");
const profileNameInput = document.getElementById("profileDisplayName");
const profileWhatsappInput = document.getElementById("profileWhatsapp");
const profileMessage = document.getElementById("customerProfileMessage");
const saveProfileButton = document.getElementById("saveCustomerProfile");
let currentUser = null;

async function loadDashboard() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = "login.html";
    return;
  }
  currentUser = user;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("email,role,created_at,display_name,whatsapp")
    .eq("id", user.id)
    .maybeSingle();

  if (error) console.error("Profile error:", error.message);

  document.getElementById("userEmail").textContent = user.email || "Unknown";
  document.getElementById("userRole").textContent = profile?.role || "user";
  document.getElementById("userId").textContent = user.id;
  document.getElementById("createdAt").textContent = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString("id-ID") : "-";

  profileNameInput.value = profile?.display_name || "";
  profileWhatsappInput.value = profile?.whatsapp || "";

  if (profile?.role === "admin") document.getElementById("adminPanel").style.display = "block";
}

profileForm?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentUser) return;
  const displayName = profileNameInput.value.trim();
  const whatsapp = profileWhatsappInput.value.trim().replace(/[\\s()+.-]/g, "");
  if (displayName.length > 60) {
    profileMessage.textContent = "Nama tampilan maksimal 60 karakter.";
    return;
  }
  if (whatsapp && !/^\\d{8,20}$/.test(whatsapp)) {
    profileMessage.textContent = "Nomor WhatsApp harus 8–20 digit. Gunakan kode negara, misalnya 62.";
    return;
  }
  saveProfileButton.disabled = true;
  profileMessage.textContent = "Menyimpan profil...";
  const { error } = await supabase.from("profiles").update({
    display_name: displayName || null,
    whatsapp: whatsapp || null,
    updated_at: new Date().toISOString()
  }).eq("id", currentUser.id);
  if (error) {
    profileMessage.textContent = "Gagal menyimpan profil: " + error.message;
  } else {
    profileMessage.textContent = "Profil berhasil disimpan.";
  }
  saveProfileButton.disabled = false;
});

document.getElementById("logoutButton").addEventListener("click", async () => {
  const button = document.getElementById("logoutButton");
  button.disabled = true;
  button.textContent = "Logging out...";
  const { error } = await supabase.auth.signOut();
  if (error) {
    alert(error.message);
    button.disabled = false;
    button.textContent = "Logout";
    return;
  }
  window.location.href = "login.html";
});

loadDashboard();
