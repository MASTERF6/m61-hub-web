
import { supabase } from "./supabase.js";

// REGISTER
export async function registerUser(email, password) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password
  });

  if (error) throw error;

  return data;
}

// LOGIN
export async function loginUser(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password
  });

  if (error) throw error;

  return data;
}

// LOGOUT
export async function logoutUser() {
  const { error } = await supabase.auth.signOut();

  if (error) throw error;
}

// GET CURRENT USER
export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();

  if (error) throw error;

  return data.user;
}

// GET USER PROFILE
export async function getUserProfile(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, role, created_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;

  return data;
}

