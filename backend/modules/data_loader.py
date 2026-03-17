import pandas as pd
import numpy as np
import os
from datetime import datetime, timedelta
import random

def load_data(path):
    """Load sensor data from CSV file"""
    if not os.path.exists(path):
        raise FileNotFoundError(f"Data file not found: {path}")
    
    df = pd.read_csv(path)
    
    # Ensure required columns exist
    required_cols = ['temperature', 'vibration', 'pressure']
    missing_cols = [col for col in required_cols if col not in df.columns]
    
    if missing_cols:
        raise ValueError(f"Missing required columns: {missing_cols}")
    
    # Convert timestamp if exists
    if 'timestamp' in df.columns:
        df['timestamp'] = pd.to_datetime(df['timestamp'])
    
    return df

def load_data_from_db(db_session, SensorReading_model, limit=1000, equipment_id=None):
    """Load sensor data from database"""
    query = db_session.query(SensorReading_model)
    
    if equipment_id:
        query = query.filter(SensorReading_model.equipment_id == equipment_id)
    
    query = query.order_by(SensorReading_model.timestamp.desc()).limit(limit)
    
    readings = query.all()
    
    if not readings:
        return pd.DataFrame()
    
    data = [reading.to_dict() for reading in readings]
    df = pd.DataFrame(data)
    
    # Convert timestamp
    if 'timestamp' in df.columns:
        df['timestamp'] = pd.to_datetime(df['timestamp'])
    
    return df

def generate_sample_data(n_samples=1000, save_path=None):
    """Generate synthetic sensor data for testing"""
    np.random.seed(42)
    random.seed(42)
    
    # Generate timestamps
    start_time = datetime.now() - timedelta(days=30)
    timestamps = [start_time + timedelta(hours=i) for i in range(n_samples)]
    
    # Generate realistic sensor data with trends
    data = []
    base_temp = 50
    base_vib = 0.3
    base_press = 30
    
    for i in range(n_samples):
        # Simulate gradual degradation
        degradation_factor = 1 + (i / n_samples) * 0.3
        
        # Add some noise and anomalies
        temp = base_temp + np.random.normal(0, 5) * degradation_factor
        vib = base_vib + abs(np.random.normal(0, 0.1)) * degradation_factor
        press = base_press + np.random.normal(0, 3) * degradation_factor
        
        # Add occasional anomalies
        if random.random() < 0.05:  # 5% anomalies
            temp += random.choice([-20, 20])
            vib += random.choice([-0.5, 0.5])
            press += random.choice([-15, 15])
        
        # Add humidity and RPM
        humidity = 40 + np.random.normal(0, 10)
        rpm = 1500 + np.random.normal(0, 100)
        
        data.append({
            'timestamp': timestamps[i],
            'equipment_id': f'EQ-{random.randint(1, 5)}',
            'temperature': round(temp, 2),
            'vibration': round(vib, 3),
            'pressure': round(press, 2),
            'humidity': round(humidity, 2),
            'rpm': round(rpm, 2)
        })
    
    df = pd.DataFrame(data)
    
    if save_path:
        df.to_csv(save_path, index=False)
        print(f"Generated {n_samples} samples and saved to {save_path}")
    
    return df

def load_elgi_data(path, equipment_id='COMP-003'):
    """Load and format ELGi compressor data"""
    if not os.path.exists(path):
        print(f"ELGi data file not found: {path}")
        return pd.DataFrame()
        
    try:
        df = pd.read_excel(path)
        
        # Map ELGi columns to standard features
        # Columns: 'Time', 'Pressure', 'Temp (125-130)', 'F/A (45)', 'M/A (15.4)', 'Volt'
        
        # Create standard dataframe
        standard_df = pd.DataFrame()
        
        # Parse Time to timestamp (assume today's date for simplicity)
        today = datetime.now().date()
        if 'Time' in df.columns:
            # Handle various time formats
            timestamps = []
            for t in df['Time']:
                try:
                    if isinstance(t, str):
                        time_obj = datetime.strptime(t, "%H:%M:%S").time()
                    else:
                        time_obj = t # Assume it's already a time object
                    timestamps.append(datetime.combine(today, time_obj))
                except Exception:
                    # Fallback
                    timestamps.append(datetime.now())
            standard_df['timestamp'] = timestamps
        else:
            standard_df['timestamp'] = [datetime.now() - timedelta(minutes=5*i) for i in range(len(df))]
            
        standard_df['equipment_id'] = equipment_id
        
        # Map temperature
        if 'Temp (125-130)' in df.columns:
            standard_df['temperature'] = pd.to_numeric(df['Temp (125-130)'], errors='coerce').fillna(75.0)
        else:
            standard_df['temperature'] = 75.0
            
        # Map pressure
        if 'Pressure' in df.columns:
            standard_df['pressure'] = pd.to_numeric(df['Pressure'], errors='coerce').fillna(7.5)
        else:
            standard_df['pressure'] = 7.5
            
        # Extract meaningful values for vibration, humidity, and RPM from other columns
        # Motor Amps -> correlated with load/vibration somewhat
        if 'M/A (15.4)' in df.columns:
            ma = pd.to_numeric(df['M/A (15.4)'], errors='coerce').fillna(10.0)
            standard_df['vibration'] = 0.2 + (ma / 15.4) * 0.4  # Scaled to 0.2-0.6 range
            standard_df['rpm'] = 2800 + (ma / 15.4) * 200 # Scaled to near 3000
        else:
            standard_df['vibration'] = 0.4 + np.random.normal(0, 0.05, len(df))
            standard_df['rpm'] = 3000 + np.random.normal(0, 50, len(df))
            
        standard_df['humidity'] = 45.0 + np.random.normal(0, 5, len(df)) # Simulated
        
        return standard_df
    except Exception as e:
        print(f"Error loading ELGi data: {e}")
        return pd.DataFrame()
