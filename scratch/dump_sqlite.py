import sqlite3
import json
import os

db_path = os.path.join(os.getcwd(), "prisma", "dev.db")
output_path = os.path.join(os.getcwd(), "scratch", "doctors_dump.json")

print(f"Reading SQLite database from {db_path}...")

conn = sqlite3.connect(db_path)
conn.row_factory = sqlite3.Row
cursor = conn.cursor()

try:
    cursor.execute("SELECT * FROM Doctor")
    rows = cursor.fetchall()
    
    doctors = []
    for row in rows:
        doctors.append(dict(row))
        
    print(f"Found {len(doctors)} doctor records in SQLite.")
    
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(doctors, f, ensure_ascii=False, indent=2)
        
    print(f"Successfully dumped data to {output_path}")
except Exception as e:
    print(f"Error querying SQLite: {e}")
finally:
    conn.close()
