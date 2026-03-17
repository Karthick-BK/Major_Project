import numpy as np
import os
import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from config import Config
from modules.ml_models import HealthPredictor, RULPredictor, create_synthetic_labels, create_synthetic_rul
from modules.lstm_model import LSTMPredictor
from modules.anomaly_detection import AnomalyDetector
from modules.preprocessing import DataPreprocessor
from modules.feature_engineering import create_features

class PredictionPipeline:
    """Complete prediction pipeline"""
    
    def __init__(self):
        self.health_model = None
        self.rul_model = None
        self.lstm_health_model = None
        self.lstm_rul_model = None
        self.anomaly_detector = None
        self.preprocessor = None
        self.models_loaded = False
    
    def load_models(self):
        """Load pre-trained models"""
        model_dir = Config.MODEL_DIR
        os.makedirs(model_dir, exist_ok=True)
        
        # Try to load models, if they don't exist, use default
        health_model_path = os.path.join(model_dir, 'health_model.pkl')
        rul_model_path = os.path.join(model_dir, 'rul_model.pkl')
        
        if os.path.exists(health_model_path):
            self.health_model = HealthPredictor()
            self.health_model.load(health_model_path)
        
        if os.path.exists(rul_model_path):
            self.rul_model = RULPredictor()
            self.rul_model.load(rul_model_path)
        
        # Try to load LSTM models if TensorFlow is available
        try:
            lstm_health_path = os.path.join(model_dir, 'lstm_health_model.h5')
            lstm_rul_path = os.path.join(model_dir, 'lstm_rul_model.h5')
            
            if os.path.exists(lstm_health_path):
                self.lstm_health_model = LSTMPredictor(model_type='health')
                self.lstm_health_model.load(lstm_health_path)
            
            if os.path.exists(lstm_rul_path):
                self.lstm_rul_model = LSTMPredictor(model_type='rul')
                self.lstm_rul_model.load(lstm_rul_path)
        except ImportError:
            print("LSTM models not available (TensorFlow not installed)")
        
        self.models_loaded = True
    
    def predict_health(self, X, use_lstm=False):
        """Predict equipment health"""
        if not self.models_loaded:
            self.load_models()
        
        if use_lstm and self.lstm_health_model:
            if len(X.shape) == 2:
                # Need to create sequences
                from modules.feature_engineering import create_sequences
                X_seq = create_sequences(X, sequence_length=Config.LSTM_SEQUENCE_LENGTH)
                if len(X_seq) > 0:
                    return self.lstm_health_model.predict(X_seq[-1:])
            return self.lstm_health_model.predict(X)
        
        if self.health_model:
            return self.health_model.predict(X)
        
        # Fallback: simple heuristic
        X_normalized = (X - X.mean(axis=0)) / (X.std(axis=0) + 1e-6)
        health_scores = 1 - np.clip(np.abs(X_normalized).mean(axis=1), 0, 1)
        return health_scores
    
    def predict_rul(self, X, use_lstm=False):
        """Predict Remaining Useful Life"""
        if not self.models_loaded:
            self.load_models()
        
        if use_lstm and self.lstm_rul_model:
            if len(X.shape) == 2:
                from modules.feature_engineering import create_sequences
                X_seq = create_sequences(X, sequence_length=Config.LSTM_SEQUENCE_LENGTH)
                if len(X_seq) > 0:
                    return self.lstm_rul_model.predict(X_seq[-1:])
            return self.lstm_rul_model.predict(X)
        
        if self.rul_model:
            return self.rul_model.predict(X)
        
        # Fallback: simple heuristic
        X_normalized = (X - X.mean(axis=0)) / (X.std(axis=0) + 1e-6)
        degradation = np.clip(np.abs(X_normalized).mean(axis=1), 0, 1)
        rul = 1000 * (1 - degradation)
        return rul
    
    def detect_anomaly(self, X):
        """Detect anomalies"""
        if self.anomaly_detector is None:
            self.anomaly_detector = AnomalyDetector()
            # Fit on the data (in production, this should be fitted on training data)
            self.anomaly_detector.fit(X)
        
        predictions = self.anomaly_detector.predict(X)
        scores = self.anomaly_detector.predict_scores(X)
        
        return predictions, scores
    
    def predict_all(self, df, use_lstm=False):
        """Make all predictions for a dataframe"""
        # Preprocess data
        if self.preprocessor is None:
            self.preprocessor = DataPreprocessor()
            self.preprocessor.fit(df)
        
        X = self.preprocessor.transform(df)
        
        # Get predictions
        health_scores = self.predict_health(X, use_lstm)
        rul_values = self.predict_rul(X, use_lstm)
        anomaly_preds, anomaly_scores = self.detect_anomaly(X)
        
        # Determine health status
        health_status = []
        for score in health_scores:
            if score >= Config.HEALTH_THRESHOLD_GOOD:
                health_status.append('good')
            elif score >= Config.HEALTH_THRESHOLD_WARNING:
                health_status.append('warning')
            else:
                health_status.append('critical')
        
        # Determine if anomaly
        is_anomaly = (anomaly_preds == -1) | (anomaly_scores < Config.ANOMALY_THRESHOLD)
        
        return {
            'health_scores': health_scores.tolist(),
            'health_status': health_status,
            'rul': rul_values.tolist(),
            'anomaly_scores': anomaly_scores.tolist(),
            'is_anomaly': is_anomaly.tolist()
        }

# Global pipeline instance
_pipeline = None

def get_pipeline():
    """Get or create prediction pipeline"""
    global _pipeline
    if _pipeline is None:
        _pipeline = PredictionPipeline()
    return _pipeline

def predict_health(X):
    """Backward compatibility function"""
    pipeline = get_pipeline()
    return pipeline.predict_health(X)

def predict_rul(X):
    """Backward compatibility function"""
    pipeline = get_pipeline()
    return pipeline.predict_rul(X)

def detect_anomaly(X):
    """Backward compatibility function"""
    pipeline = get_pipeline()
    predictions, scores = pipeline.detect_anomaly(X)
    return predictions
