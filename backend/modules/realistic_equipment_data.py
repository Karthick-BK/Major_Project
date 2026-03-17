"""
Generate realistic equipment data for predictive maintenance
Industrial equipment examples: Motors, Pumps, Compressors, Turbines, Bearings
"""
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
import random

# Realistic equipment configurations
EQUIPMENT_CONFIGS = {
    'MOTOR-001': {
        'type': 'Electric Motor',
        'location': 'Production Line A',
        'manufacturer': 'Siemens',
        'model': '1LE1001-1AB',
        'normal_temp_range': (40, 70),
        'normal_vib_range': (0.2, 0.5),
        'normal_pressure_range': (0, 0),
        'normal_rpm': 1500
    },
    'PUMP-002': {
        'type': 'Centrifugal Pump',
        'location': 'Cooling System',
        'manufacturer': 'Grundfos',
        'model': 'CR 32-4',
        'normal_temp_range': (30, 60),
        'normal_vib_range': (0.3, 0.6),
        'normal_pressure_range': (25, 40),
        'normal_rpm': 2900
    },
    'COMP-003': {
        'type': 'Air Compressor',
        'location': 'Compressed Air Station',
        'manufacturer': 'Atlas Copco',
        'model': 'GA 11',
        'normal_temp_range': (50, 85),
        'normal_vib_range': (0.4, 0.8),
        'normal_pressure_range': (7, 10),
        'normal_rpm': 3000
    },
    'TURB-004': {
        'type': 'Steam Turbine',
        'location': 'Power Generation Unit',
        'manufacturer': 'GE Power',
        'model': 'ST-100',
        'normal_temp_range': (200, 400),
        'normal_vib_range': (0.1, 0.3),
        'normal_pressure_range': (50, 100),
        'normal_rpm': 3600
    },
    'BEAR-005': {
        'type': 'Bearing Assembly',
        'location': 'Conveyor System',
        'manufacturer': 'SKF',
        'model': '22220 E',
        'normal_temp_range': (35, 65),
        'normal_vib_range': (0.1, 0.4),
        'normal_pressure_range': (0, 0),
        'normal_rpm': 1800
    },
    'GEAR-006': {
        'type': 'Gearbox',
        'location': 'Mixing Station',
        'manufacturer': 'Bonfiglioli',
        'model': 'C 200',
        'normal_temp_range': (45, 75),
        'normal_vib_range': (0.5, 1.0),
        'normal_pressure_range': (0, 0),
        'normal_rpm': 1500
    },
    'FAN-007': {
        'type': 'Industrial Fan',
        'location': 'Ventilation System',
        'manufacturer': 'Howden',
        'model': 'HTF-500',
        'normal_temp_range': (20, 50),
        'normal_vib_range': (0.2, 0.5),
        'normal_pressure_range': (0, 0),
        'normal_rpm': 1200
    },
    'VALV-008': {
        'type': 'Control Valve',
        'location': 'Process Line B',
        'manufacturer': 'Fisher',
        'model': 'Cavitation Control',
        'normal_temp_range': (30, 80),
        'normal_vib_range': (0.1, 0.3),
        'normal_pressure_range': (20, 50),
        'normal_rpm': 0
    }
}

def generate_realistic_sensor_data(equipment_id, n_samples=1000, degradation_rate=0.1):
    """Generate realistic sensor data for industrial equipment"""
    if equipment_id not in EQUIPMENT_CONFIGS:
        equipment_id = 'MOTOR-001'  # Default
    
    config = EQUIPMENT_CONFIGS[equipment_id]
    np.random.seed(hash(equipment_id) % 1000)
    random.seed(hash(equipment_id) % 1000)
    
    # Generate timestamps
    start_time = datetime.now() - timedelta(days=30)
    timestamps = [start_time + timedelta(hours=i) for i in range(n_samples)]
    
    data = []
    base_temp = (config['normal_temp_range'][0] + config['normal_temp_range'][1]) / 2
    base_vib = (config['normal_vib_range'][0] + config['normal_vib_range'][1]) / 2
    base_press = (config['normal_pressure_range'][0] + config['normal_pressure_range'][1]) / 2 if config['normal_pressure_range'][1] > 0 else 0
    base_rpm = config['normal_rpm']
    
    for i, timestamp in enumerate(timestamps):
        # Gradual degradation over time
        degradation = 1 + (i / n_samples) * degradation_rate
        
        # Add daily cycle (equipment runs hotter during day)
        hour = timestamp.hour
        daily_factor = 1 + 0.1 * np.sin((hour / 24) * 2 * np.pi - np.pi/2)
        
        # Temperature with realistic variation
        temp = base_temp * daily_factor * degradation + np.random.normal(0, 3)
        temp = np.clip(temp, config['normal_temp_range'][0] * 0.8, config['normal_temp_range'][1] * 1.5)
        
        # Vibration increases with degradation
        vib = base_vib * degradation + abs(np.random.normal(0, 0.05))
        vib = np.clip(vib, config['normal_vib_range'][0] * 0.5, config['normal_vib_range'][1] * 2)
        
        # Pressure (if applicable)
        if base_press > 0:
            press = base_press * degradation + np.random.normal(0, 2)
            press = np.clip(press, config['normal_pressure_range'][0] * 0.8, config['normal_pressure_range'][1] * 1.3)
        else:
            press = 0
        
        # RPM with slight variation
        rpm = base_rpm + np.random.normal(0, base_rpm * 0.02)
        rpm = max(0, rpm)
        
        # Humidity (ambient)
        humidity = 40 + np.random.normal(0, 10)
        humidity = np.clip(humidity, 20, 80)
        
        # Occasional anomalies (5% chance)
        is_anomaly = random.random() < 0.05
        if is_anomaly:
            temp += random.choice([-15, 20])
            vib += random.choice([-0.3, 0.5])
            if base_press > 0:
                press += random.choice([-10, 15])
        
        data.append({
            'timestamp': timestamp.isoformat(),
            'equipment_id': equipment_id,
            'temperature': round(temp, 2),
            'vibration': round(vib, 3),
            'pressure': round(press, 2),
            'humidity': round(humidity, 2),
            'rpm': round(rpm, 2)
        })
    
    return pd.DataFrame(data)

def generate_all_equipment_data(n_samples_per_equipment=1000):
    """Generate data for all equipment"""
    all_data = []
    
    for equipment_id in EQUIPMENT_CONFIGS.keys():
        df = generate_realistic_sensor_data(equipment_id, n_samples_per_equipment)
        all_data.append(df)
    
    combined_df = pd.concat(all_data, ignore_index=True)
    combined_df = combined_df.sort_values('timestamp').reset_index(drop=True)
    
    return combined_df

if __name__ == '__main__':
    # Generate realistic data
    print("Generating realistic equipment data...")
    df = generate_all_equipment_data(n_samples_per_equipment=500)
    
    # Save to CSV
    output_path = 'data/realistic_sensor_data.csv'
    df.to_csv(output_path, index=False)
    print(f"✓ Generated {len(df)} samples for {len(EQUIPMENT_CONFIGS)} equipment")
    print(f"✓ Saved to {output_path}")
    print(f"\nEquipment list:")
    for eq_id, config in EQUIPMENT_CONFIGS.items():
        print(f"  - {eq_id}: {config['type']} ({config['location']})")
    print(f"\nSample data:")
    print(df.head(10))
