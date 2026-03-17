import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.covariance import EllipticEnvelope
from scipy import stats

class AnomalyDetector:
    """Anomaly detection using multiple methods"""
    
    def __init__(self, method='isolation_forest', contamination=0.1):
        """
        Initialize anomaly detector
        
        Args:
            method: 'isolation_forest', 'elliptic_envelope', or 'statistical'
            contamination: Expected proportion of anomalies (for isolation forest)
        """
        self.method = method
        self.contamination = contamination
        self.model = None
        self.is_fitted = False
        
        if method == 'isolation_forest':
            self.model = IsolationForest(
                contamination=contamination,
                random_state=42,
                n_jobs=-1
            )
        elif method == 'elliptic_envelope':
            self.model = EllipticEnvelope(
                contamination=contamination,
                random_state=42
            )
        elif method == 'statistical':
            self.model = None  # Statistical method doesn't need a model
        else:
            raise ValueError(f"Unknown method: {method}")
    
    def fit(self, X):
        """Fit the anomaly detector"""
        if self.method == 'statistical':
            # Store statistics for statistical method
            self.mean = np.mean(X, axis=0)
            self.std = np.std(X, axis=0)
            self.is_fitted = True
        else:
            self.model.fit(X)
            self.is_fitted = True
        return self
    
    def predict(self, X):
        """Detect anomalies (returns 1 for normal, -1 for anomaly)"""
        if not self.is_fitted:
            raise ValueError("Detector must be fitted before prediction")
        
        if self.method == 'statistical':
            return self._statistical_detection(X)
        else:
            return self.model.predict(X)
    
    def predict_scores(self, X):
        """Get anomaly scores (lower scores indicate anomalies)"""
        if not self.is_fitted:
            raise ValueError("Detector must be fitted before prediction")
        
        if self.method == 'statistical':
            return self._statistical_scores(X)
        elif self.method == 'isolation_forest':
            return self.model.score_samples(X)
        else:  # elliptic_envelope
            return self.model.decision_function(X)
    
    def _statistical_detection(self, X, threshold=3):
        """Statistical anomaly detection using Z-score"""
        z_scores = np.abs((X - self.mean) / (self.std + 1e-6))
        max_z_scores = np.max(z_scores, axis=1)
        anomalies = (max_z_scores > threshold).astype(int)
        # Convert to -1 (anomaly) and 1 (normal) format
        return np.where(anomalies == 1, -1, 1)
    
    def _statistical_scores(self, X):
        """Statistical anomaly scores"""
        z_scores = np.abs((X - self.mean) / (self.std + 1e-6))
        max_z_scores = np.max(z_scores, axis=1)
        # Convert to negative scores (lower = more anomalous)
        return -max_z_scores

def detect_anomaly(X, method='isolation_forest', contamination=0.1):
    """Simple anomaly detection function for backward compatibility"""
    detector = AnomalyDetector(method=method, contamination=contamination)
    detector.fit(X)
    return detector.predict(X)

def detect_anomaly_with_scores(X, method='isolation_forest', contamination=0.1):
    """Detect anomalies and return scores"""
    detector = AnomalyDetector(method=method, contamination=contamination)
    detector.fit(X)
    predictions = detector.predict(X)
    scores = detector.predict_scores(X)
    return predictions, scores
