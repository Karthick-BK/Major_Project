import pandas as pd
import json

df = pd.read_excel('d:/Major Project/Project/predictive_maintenance_project/ELGi Data.xlsx')
cols = df.columns.tolist()
first = df.iloc[0].astype(str).to_dict()
with open('d:/Major Project/Project/predictive_maintenance_project/backend/tmp_read_cols.json', 'w') as f:
    json.dump({'cols': cols, 'first': first}, f)
