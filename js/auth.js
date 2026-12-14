
import { supabase } from "./supabase.js";

// ==============================
// REGISTER USER
// ==============================
export async function registerUser(email, password) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo:
        "https://masterf6.github.io/m61-hub-web/login.html"
    }
  });

  if (error) throw error;

  return data;
}

// ==============================
// RESEND CONFIRMATION EMAIL
// ==============================
export async function resendConfirmationEmail(email) {
  const { data, error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo:
        "https://masterf6.github.io/m61-hub-web/login.html"
    }
  });

  if (error) throw error;

  return data;
}

// ==============================
// LOGIN USER
// ==============================
export async function loginUser(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) throw error;

  return data;
}

// ==============================
// LOGOUT USER
// ==============================
export async function logoutUser() {
  const { error } = await supabase.auth.signOut();

  if (error) throw error;
}

// ==============================
// GET CURRENT USER
// ==============================
export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();

  if (error) throw error;

  return data.user;
}

// ==============================
// GET USER PROFILE
// ==============================
export async function getUserProfile(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, role, created_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;

  return data;
}

// ==============================
// SEND PASSWORD RESET EMAIL
// ==============================
export async function sendPasswordResetEmail(email) {
  const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: "https://masterf6.github.io/m61-hub-web/reset-password.html"
  });

  if (error) throw error;
  return data;
}

// ==============================
// UPDATE PASSWORD AFTER RECOVERY
// ==============================
export async function updatePassword(newPassword) {
  const { data, error } = await supabase.auth.updateUser({
    password: newPassword
  });

  if (error) throw error;
  return data;
}

