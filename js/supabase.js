
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://pfqnstomyrdmanmymhaq.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_caxZRqBtCLnNxTwDDkmZIw_Q7wDJl3B";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

