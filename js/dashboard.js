
import {
  supabase
} from "./supabase.js";

async function loadDashboard() {
  const { data: { user }, error: authError } =
    await supabase.auth.getUser();

  if (authError || !user) {
    window.location.href = "login.html";
    return;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("email, role, created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Profile error:", error.message);
  }

  document.getElementById("userEmail").textContent =
    user.email || "Unknown";

  document.getElementById("userRole").textContent =
    profile?.role || "user";

  document.getElementById("userId").textContent =
    user.id;

  document.getElementById("createdAt").textContent =
    profile?.created_at
      ? new Date(profile.created_at).toLocaleDateString("id-ID")
      : "-";

  const adminPanel = document.getElementById("adminPanel");

  if (profile?.role === "admin") {
    adminPanel.style.display = "block";
  }
}

document.getElementById("logoutButton").addEventListener(
  "click",
  async () => {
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
  }
);

loadDashboard();

