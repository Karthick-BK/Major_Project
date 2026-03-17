from flask_sqlalchemy import SQLAlchemy
from datetime import datetime, timezone

db = SQLAlchemy()

# Helper function for UTC datetime defaults (to avoid deprecation warning)
def utc_now():
    return datetime.now(timezone.utc)

class User(db.Model):
    """User model for authentication"""
    __tablename__ = 'users'
    
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=utc_now)
    is_active = db.Column(db.Boolean, default=True)
    
    def to_dict(self):
        return {
            'id': self.id,
            'username': self.username,
            'email': self.email,
            'created_at': self.created_at.isoformat()
        }

class Equipment(db.Model):
    """Equipment model for storing machine details"""
    __tablename__ = 'equipment'
    
    id = db.Column(db.String(50), primary_key=True)
    name = db.Column(db.String(100))
    type = db.Column(db.String(50), nullable=False)
    location = db.Column(db.String(100))
    manufacturer = db.Column(db.String(100))
    model = db.Column(db.String(100))
    installation_date = db.Column(db.DateTime)
    
    # Simulation/Threshold fields
    min_temp = db.Column(db.Float, default=40.0)
    max_temp = db.Column(db.Float, default=70.0)
    min_vib = db.Column(db.Float, default=0.2)
    max_vib = db.Column(db.Float, default=0.5)
    min_press = db.Column(db.Float, default=0.0)
    max_press = db.Column(db.Float, default=0.0)
    normal_rpm = db.Column(db.Float, default=1500.0)

    created_at = db.Column(db.DateTime, default=utc_now)
    is_active = db.Column(db.Boolean, default=True)
    
    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'type': self.type,
            'location': self.location,
            'manufacturer': self.manufacturer,
            'model': self.model,
            'installation_date': self.installation_date.isoformat() if self.installation_date else None,
            'status': self.get_latest_status(),
            'config': {
                'normal_temp_range': [self.min_temp, self.max_temp],
                'normal_vib_range': [self.min_vib, self.max_vib],
                'normal_pressure_range': [self.min_press, self.max_press],
                'normal_rpm': self.normal_rpm
            }
        }
    
    def get_latest_status(self):
        # This will be used to get the latest prediction status
        latest_pred = Prediction.query.filter_by(equipment_id=self.id).order_by(Prediction.timestamp.desc()).first()
        return latest_pred.health_status if latest_pred else 'unknown'

class MaintenanceTask(db.Model):
    """Maintenance tasks model"""
    __tablename__ = 'maintenance_tasks'
    
    id = db.Column(db.Integer, primary_key=True)
    equipment_id = db.Column(db.String(50), db.ForeignKey('equipment.id'), nullable=False)
    type = db.Column(db.String(50), nullable=False) # preventive, corrective, predictive
    scheduled_date = db.Column(db.DateTime, nullable=False)
    completed_date = db.Column(db.DateTime)
    status = db.Column(db.String(20), default='pending') # pending, in-progress, completed, cancelled
    description = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=utc_now)
    
    def to_dict(self):
        return {
            'id': self.id,
            'equipment_id': self.equipment_id,
            'type': self.type,
            'scheduled_date': self.scheduled_date.isoformat() if self.scheduled_date else None,
            'completed_date': self.completed_date.isoformat() if self.completed_date else None,
            'status': self.status,
            'description': self.description,
            'created_at': self.created_at.isoformat()
        }

class Alert(db.Model):
    """Alerts and notifications model"""
    __tablename__ = 'alerts'
    
    id = db.Column(db.Integer, primary_key=True)
    equipment_id = db.Column(db.String(50), db.ForeignKey('equipment.id'))
    severity = db.Column(db.String(20)) # info, warning, critical
    message = db.Column(db.Text, nullable=False)
    timestamp = db.Column(db.DateTime, default=utc_now)
    is_read = db.Column(db.Boolean, default=False)
    is_active = db.Column(db.Boolean, default=True)
    
    def to_dict(self):
        return {
            'id': self.id,
            'equipment_id': self.equipment_id,
            'severity': self.severity,
            'message': self.message,
            'timestamp': self.timestamp.isoformat(),
            'is_read': self.is_read,
            'is_active': self.is_active
        }

class SensorReading(db.Model):
    """Sensor reading model"""
    __tablename__ = 'sensor_readings'
    
    id = db.Column(db.Integer, primary_key=True)
    equipment_id = db.Column(db.String(50), nullable=False, index=True)
    timestamp = db.Column(db.DateTime, default=utc_now, index=True)
    temperature = db.Column(db.Float, nullable=False)
    vibration = db.Column(db.Float, nullable=False)
    pressure = db.Column(db.Float, nullable=False)
    humidity = db.Column(db.Float)
    rpm = db.Column(db.Float)
    created_at = db.Column(db.DateTime, default=utc_now)
    
    def to_dict(self):
        return {
            'id': self.id,
            'equipment_id': self.equipment_id,
            'timestamp': self.timestamp.isoformat(),
            'temperature': self.temperature,
            'vibration': self.vibration,
            'pressure': self.pressure,
            'humidity': self.humidity,
            'rpm': self.rpm,
            'created_at': self.created_at.isoformat()
        }

class Prediction(db.Model):
    """Prediction model for storing ML predictions"""
    __tablename__ = 'predictions'
    
    id = db.Column(db.Integer, primary_key=True)
    sensor_reading_id = db.Column(db.Integer, db.ForeignKey('sensor_readings.id'), nullable=False)
    equipment_id = db.Column(db.String(50), nullable=False, index=True)
    timestamp = db.Column(db.DateTime, default=utc_now, index=True)
    health_score = db.Column(db.Float, nullable=False)
    health_status = db.Column(db.String(20), nullable=False)  # good, warning, critical
    rul = db.Column(db.Float)  # Remaining Useful Life in hours
    anomaly_score = db.Column(db.Float)
    is_anomaly = db.Column(db.Boolean, default=False)
    model_used = db.Column(db.String(50))
    created_at = db.Column(db.DateTime, default=utc_now)
    
    sensor_reading = db.relationship('SensorReading', backref='predictions')
    
    def to_dict(self):
        return {
            'id': self.id,
            'sensor_reading_id': self.sensor_reading_id,
            'equipment_id': self.equipment_id,
            'timestamp': self.timestamp.isoformat(),
            'health_score': self.health_score,
            'health_status': self.health_status,
            'rul': self.rul,
            'anomaly_score': self.anomaly_score,
            'is_anomaly': self.is_anomaly,
            'model_used': self.model_used,
            'created_at': self.created_at.isoformat()
        }

class ModelMetrics(db.Model):
    """Model performance metrics"""
    __tablename__ = 'model_metrics'
    
    id = db.Column(db.Integer, primary_key=True)
    model_name = db.Column(db.String(50), nullable=False)
    model_type = db.Column(db.String(50), nullable=False)  # health, rul, anomaly
    accuracy = db.Column(db.Float)
    precision = db.Column(db.Float)
    recall = db.Column(db.Float)
    f1_score = db.Column(db.Float)
    mse = db.Column(db.Float)  # Mean Squared Error for regression
    mae = db.Column(db.Float)  # Mean Absolute Error
    training_date = db.Column(db.DateTime, default=utc_now)
    is_active = db.Column(db.Boolean, default=True)
    
    def to_dict(self):
        return {
            'id': self.id,
            'model_name': self.model_name,
            'model_type': self.model_type,
            'accuracy': self.accuracy,
            'precision': self.precision,
            'recall': self.recall,
            'f1_score': self.f1_score,
            'mse': self.mse,
            'mae': self.mae,
            'training_date': self.training_date.isoformat(),
            'is_active': self.is_active
        }
