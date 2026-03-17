
"""
Real-time Equipment Simulator
Simulates physical equipment behavior including thermal inertia, vibration progression,
and operational cycles.
"""
import random
import time
import math
from datetime import datetime, timezone
import numpy as np

class EquipmentState:
    def __init__(self, equipment_id, config):
        self.equipment_id = equipment_id
        self.config = config
        
        # Initial Physics State
        self.current_temp = (config['normal_temp_range'][0] + config['normal_temp_range'][1]) / 2
        self.target_temp = self.current_temp
        self.current_vib = config['normal_vib_range'][0]
        self.current_pressure = (config['normal_pressure_range'][0] + config['normal_pressure_range'][1]) / 2 if config['normal_pressure_range'][1] > 0 else 0
        self.current_rpm = config['normal_rpm']
        
        # Health State
        self.health_score = 1.0
        self.deterioration_rate = 0.0001  # Slow natural wear
        self.is_running = True
        self.fault_mode = None  # None, 'overheat', 'imbalance', 'pressure_loss'
        
        # Simulation Parameters
        self.thermal_inertia = 0.1  # How fast temp changes (0-1)
        self.last_update = time.time()
        self.auto_faults = True  # Enable random fault injection

    def update(self):
        """Update equipment state based on elapsed time and physics rules"""
        now = time.time()
        dt = now - self.last_update
        self.last_update = now
        
        # 1. Operational Cycle (turn on/off randomly every few hours - suppressed for demo to keep active)
        # We'll keep it running for the demo to show data
        
        # 2. Physics Simulation
        if self.is_running:
            # Target Temperature Calculation
            # Base temp + load factor + multi-layered noise
            # Layer 1: Long term oscillation (30 mins)
            long_term_cycle = 0.15 * math.sin(now / 1800)
            # Layer 2: Short term load fluctuations (5 mins)
            short_term_load = 0.1 * math.sin(now / 300)
            # Layer 3: High frequency jitter (reduced for stabilizer)
            jitter = random.gauss(0, 0.02)
            
            load_factor = long_term_cycle + short_term_load + jitter
            
            base_target = (self.config['normal_temp_range'][0] + self.config['normal_temp_range'][1]) / 2
            
            if self.fault_mode == 'overheat':
                base_target *= 1.4 + (0.2 * math.sin(now / 60)) # Fluctuating overheat
                
            self.target_temp = base_target * (1 + load_factor)
            
            # Apply Thermal Inertia (New Temp = Old Temp + (Target - Old) * Inertia * dt)
            # Adjust inertia for dt (assuming inertia is per second)
            # Higher heat = higher dissipation rate
            dissipation_factor = 1.0 + (max(0, self.current_temp - base_target) * 0.01)
            step_inertia = self.thermal_inertia * dt * dissipation_factor
            step_inertia = max(0, min(1, step_inertia)) # Clamp 0-1
            
            self.current_temp += (self.target_temp - self.current_temp) * step_inertia
            
            # Add measurement noise (reduced for stabilizer)
            measured_temp = self.current_temp + random.gauss(0, 0.1)
            
            # Vibration Logic
            # Vibration has spectral components - simulate with composite sine waves
            vibr_harmonics = 0.05 * math.sin(now * 10) + 0.02 * math.sin(now * 50)
            base_vib = self.config['normal_vib_range'][0]
            
            if self.fault_mode == 'imbalance':
                 base_vib = self.config['normal_vib_range'][1] * (1.5 + 0.5 * random.random())
            
            # Vibration noise is higher at higher RPMS and lower health
            vib_noise_scale = 0.03 * (self.current_rpm / 1000) * (2.0 - self.health_score)
            self.current_vib = base_vib * (1.1 - self.health_score) + vibr_harmonics + abs(random.gauss(0, vib_noise_scale))
            
            # Pressure Logic
            if self.current_pressure > 0:
                base_press = (self.config['normal_pressure_range'][0] + self.config['normal_pressure_range'][1]) / 2
                # Pressure follows load slightly
                press_load_factor = 0.05 * short_term_load
                
                if self.fault_mode == 'pressure_loss':
                    base_press *= 0.5 + 0.1 * math.sin(now / 10) # Erratic pressure loss
                
                press_noise = random.gauss(0, 0.5)
                self.current_pressure = base_press * (1 + press_load_factor) + press_noise
                
            # RPM Logic (fluctuates slightly with load and health)
            rpm_sag = 100 * (1.0 - self.health_score) + 50 * load_factor
            self.current_rpm = self.config['normal_rpm'] - rpm_sag + random.gauss(0, 3)

        # 3. Health Deterioration
        if self.is_running:
            # Deterioration accelerates when faulty or running hot
            temp_stress = max(1.0, self.current_temp / (self.config['normal_temp_range'][1] if self.config['normal_temp_range'][1] > 0 else 1))
            vib_stress = max(1.0, self.current_vib / (self.config['normal_vib_range'][1] if self.config['normal_vib_range'][1] > 0 else 1))
            
            stress_factor = temp_stress * vib_stress
            self.health_score -= self.deterioration_rate * dt * stress_factor
            if self.health_score < 0.05: self.health_score = 0.05
            
        # 4. Random Fault Injection (Rarely)
        if hasattr(self, 'auto_faults') and self.auto_faults and random.random() < 0.0005 * dt:
            start_fault = random.choice(['overheat', 'imbalance', 'pressure_loss'])
            if start_fault:
                print(f"Injecting fault {start_fault} into {self.equipment_id}")
                self.fault_mode = start_fault

        return {
            'timestamp': datetime.now(timezone.utc),
            'equipment_id': self.equipment_id,
            'temperature': round(measured_temp, 2),
            'vibration': round(self.current_vib, 4),
            'pressure': round(self.current_pressure, 2),
            'humidity': round(45 + random.gauss(0, 1), 2), # Ambient
            'rpm': round(self.current_rpm, 0)
        }

class EquipmentSimulator:
    def __init__(self, equipment_configs):
        self.states = {}
        for eq_id, config in equipment_configs.items():
            self.states[eq_id] = EquipmentState(eq_id, config)
            
    def update_all(self):
        readings = []
        for state in self.states.values():
            readings.append(state.update())
        return readings
