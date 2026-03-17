import pandas as pd
import sys

file_path = "d:/Major Project/Project/predictive_maintenance_project/ELGi Data.xlsx"
try:
    df = pd.read_excel(file_path)
    print("Columns:", df.columns.tolist())
    print("Shape:", df.shape)
    print(df.head())
except Exception as e:
    print("Error:", e)
