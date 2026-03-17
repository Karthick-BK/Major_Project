import numpy as np
import joblib
import os
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.ensemble import GradientBoostingClassifier, GradientBoostingRegressor
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score
from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
import xgboost as xgb
import lightgbm as lgb

class HealthPredictor:
    """Machine learning model for equipment health prediction"""
    
    def __init__(self, model_type='random_forest'):
        """
        Initialize health predictor
        
        Args:
            model_type: 'random_forest', 'xgboost', 'lightgbm', or 'gradient_boosting'
        """
        self.model_type = model_type
        self.model = None
        self.is_trained = False
        
        if model_type == 'random_forest':
            self.model = RandomForestClassifier(
                n_estimators=100,
                max_depth=10,
                random_state=42,
                n_jobs=-1
            )
        elif model_type == 'xgboost':
            self.model = xgb.XGBClassifier(
                n_estimators=100,
                max_depth=6,
                learning_rate=0.1,
                random_state=42
            )
        elif model_type == 'lightgbm':
            self.model = lgb.LGBMClassifier(
                n_estimators=100,
                max_depth=6,
                learning_rate=0.1,
                random_state=42
            )
        elif model_type == 'gradient_boosting':
            self.model = GradientBoostingClassifier(
                n_estimators=100,
                max_depth=5,
                learning_rate=0.1,
                random_state=42
            )
        else:
            raise ValueError(f"Unknown model type: {model_type}")
    
    def train(self, X, y):
        """Train the model"""
        self.model.fit(X, y)
        self.is_trained = True
        return self
    
    def predict(self, X):
        """Predict health scores"""
        if not self.is_trained:
            raise ValueError("Model must be trained before prediction")
        return self.model.predict_proba(X)[:, 1]  # Probability of good health
    
    def predict_class(self, X):
        """Predict health class"""
        if not self.is_trained:
            raise ValueError("Model must be trained before prediction")
        return self.model.predict(X)
    
    def evaluate(self, X, y):
        """Evaluate model performance"""
        if not self.is_trained:
            raise ValueError("Model must be trained before evaluation")
        
        y_pred = self.model.predict(X)
        y_pred_proba = self.model.predict_proba(X)[:, 1]
        
        metrics = {
            'accuracy': accuracy_score(y, y_pred),
            'precision': precision_score(y, y_pred, average='weighted', zero_division=0),
            'recall': recall_score(y, y_pred, average='weighted', zero_division=0),
            'f1_score': f1_score(y, y_pred, average='weighted', zero_division=0)
        }
        
        return metrics
    
    def save(self, filepath):
        """Save model to file"""
        if not self.is_trained:
            raise ValueError("Model must be trained before saving")
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        joblib.dump(self.model, filepath)
    
    def load(self, filepath):
        """Load model from file"""
        self.model = joblib.load(filepath)
        self.is_trained = True
        return self

class RULPredictor:
    """Machine learning model for Remaining Useful Life prediction"""
    
    def __init__(self, model_type='random_forest'):
        """
        Initialize RUL predictor
        
        Args:
            model_type: 'random_forest', 'xgboost', 'lightgbm', or 'gradient_boosting'
        """
        self.model_type = model_type
        self.model = None
        self.is_trained = False
        
        if model_type == 'random_forest':
            self.model = RandomForestRegressor(
                n_estimators=100,
                max_depth=10,
                random_state=42,
                n_jobs=-1
            )
        elif model_type == 'xgboost':
            self.model = xgb.XGBRegressor(
                n_estimators=100,
                max_depth=6,
                learning_rate=0.1,
                random_state=42
            )
        elif model_type == 'lightgbm':
            self.model = lgb.LGBMRegressor(
                n_estimators=100,
                max_depth=6,
                learning_rate=0.1,
                random_state=42
            )
        elif model_type == 'gradient_boosting':
            self.model = GradientBoostingRegressor(
                n_estimators=100,
                max_depth=5,
                learning_rate=0.1,
                random_state=42
            )
        else:
            raise ValueError(f"Unknown model type: {model_type}")
    
    def train(self, X, y):
        """Train the model"""
        self.model.fit(X, y)
        self.is_trained = True
        return self
    
    def predict(self, X):
        """Predict RUL values"""
        if not self.is_trained:
            raise ValueError("Model must be trained before prediction")
        predictions = self.model.predict(X)
        # Ensure non-negative predictions
        return np.maximum(predictions, 0)
    
    def evaluate(self, X, y):
        """Evaluate model performance"""
        if not self.is_trained:
            raise ValueError("Model must be trained before evaluation")
        
        y_pred = self.predict(X)
        
        metrics = {
            'mse': mean_squared_error(y, y_pred),
            'mae': mean_absolute_error(y, y_pred),
            'rmse': np.sqrt(mean_squared_error(y, y_pred)),
            'r2_score': r2_score(y, y_pred)
        }
        
        return metrics
    
    def save(self, filepath):
        """Save model to file"""
        if not self.is_trained:
            raise ValueError("Model must be trained before saving")
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        joblib.dump(self.model, filepath)
    
    def load(self, filepath):
        """Load model from file"""
        self.model = joblib.load(filepath)
        self.is_trained = True
        return self

def create_synthetic_labels(X, health_threshold=0.7):
    """Create synthetic health labels for training"""
    # Simple heuristic: health based on feature values
    # Normalize features and calculate health score
    X_normalized = (X - X.mean(axis=0)) / (X.std(axis=0) + 1e-6)
    health_scores = 1 - np.clip(np.abs(X_normalized).mean(axis=1), 0, 1)
    
    # Convert to binary labels
    health_labels = (health_scores >= health_threshold).astype(int)
    
    return health_labels, health_scores

def create_synthetic_rul(X, base_rul=1000):
    """Create synthetic RUL labels for training"""
    # Simple heuristic: RUL decreases with feature magnitude
    X_normalized = (X - X.mean(axis=0)) / (X.std(axis=0) + 1e-6)
    degradation = np.clip(np.abs(X_normalized).mean(axis=1), 0, 1)
    rul = base_rul * (1 - degradation)
    
    return rul
