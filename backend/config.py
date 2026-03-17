import os
from datetime import timedelta

class Config:
    """Application configuration"""
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'dev-secret-key-change-in-production'
    SQLALCHEMY_DATABASE_URI = os.environ.get('DATABASE_URL') or 'sqlite:///predictive_maintenance.db'
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    JWT_SECRET_KEY = os.environ.get('JWT_SECRET_KEY') or 'jwt-secret-key-change-in-production'
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=24)
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=30)
    
    # ML Model paths
    MODEL_DIR = os.path.join(os.path.dirname(__file__), 'models')
    DATA_DIR = os.path.join(os.path.dirname(__file__), 'data')
    
    # Model configuration
    LSTM_SEQUENCE_LENGTH = 60
    LSTM_FEATURES = ['temperature', 'vibration', 'pressure', 'humidity', 'rpm']
    
    # Prediction thresholds
    HEALTH_THRESHOLD_GOOD = 0.7
    HEALTH_THRESHOLD_WARNING = 0.4
    ANOMALY_THRESHOLD = -0.5
