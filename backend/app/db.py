import os
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()
db = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
MODELS = [os.getenv("MODEL_A", "bulbul:v4-flash"), os.getenv("MODEL_B", "bulbul:v3")]
