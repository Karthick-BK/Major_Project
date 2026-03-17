import numpy as np
import os
try:
    from tensorflow.keras.models import Sequential, load_model
    from tensorflow.keras.layers import LSTM, Dense, Dropout, Bidirectional
    from tensorflow.keras.optimizers import Adam
    from tensorflow.keras.callbacks import EarlyStopping, ModelCheckpoint
    from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
    TENSORFLOW_AVAILABLE = True
except ImportError:
    print("TensorFlow not available. LSTM models will be disabled.")
    TENSORFLOW_AVAILABLE = False
    # Define dummy classes/functions to prevent errors
    class Sequential:
        pass
    def load_model(*args, **kwargs):
        raise ImportError("TensorFlow not available")
    class LSTM:
        pass
    class Dense:
        pass
    class Dropout:
        pass
    class Bidirectional:
        pass
    class Adam:
        pass
    class EarlyStopping:
        pass
    class ModelCheckpoint:
        pass
    def mean_squared_error(*args, **kwargs):
        return 0
    def mean_absolute_error(*args, **kwargs):
        return 0
    def r2_score(*args, **kwargs):
        return 0

class LSTMPredictor:
    """LSTM model for time series prediction"""
    
    def __init__(self, sequence_length=60, n_features=5, model_type='health'):
        """
        Initialize LSTM predictor
        
        Args:
            sequence_length: Length of input sequences
            n_features: Number of features
            model_type: 'health' or 'rul'
        """
        if not TENSORFLOW_AVAILABLE:
            raise ImportError("TensorFlow not available. LSTM models cannot be used.")
        
        self.sequence_length = sequence_length
        self.n_features = n_features
        self.model_type = model_type
        self.model = None
        self.is_trained = False
    
    def build_model(self, lstm_units=[64, 32], dropout_rate=0.2, n_features=None):
        """Build LSTM model architecture"""
        # Use provided n_features or default
        if n_features is not None:
            self.n_features = n_features
        
        self.model = Sequential()
        
        # First LSTM layer
        self.model.add(LSTM(
            lstm_units[0],
            return_sequences=True,
            input_shape=(self.sequence_length, self.n_features)
        ))
        self.model.add(Dropout(dropout_rate))
        
        # Additional LSTM layers
        for units in lstm_units[1:]:
            self.model.add(LSTM(units, return_sequences=len(lstm_units) > 2))
            self.model.add(Dropout(dropout_rate))
        
        # Dense layers
        self.model.add(Dense(32, activation='relu'))
        self.model.add(Dropout(dropout_rate))
        
        # Output layer
        if self.model_type == 'health':
            self.model.add(Dense(1, activation='sigmoid'))  # Health score 0-1
        else:  # RUL
            self.model.add(Dense(1, activation='relu'))  # RUL (non-negative)
        
        # Compile model
        optimizer = Adam(learning_rate=0.001)
        if self.model_type == 'health':
            self.model.compile(
                optimizer=optimizer,
                loss='binary_crossentropy',
                metrics=['accuracy']
            )
        else:
            self.model.compile(
                optimizer=optimizer,
                loss='mse',
                metrics=['mae']
            )
        
        return self.model
    
    def _create_sequences(self, X, y=None):
        """Create sequences from 2D input for LSTM"""
        if len(X.shape) != 2:
            return X, y
        
        X = np.array(X)
        if y is not None:
            y = np.array(y)
        
        # If we don't have enough samples, pad with zeros or use available samples
        if len(X) < self.sequence_length:
            # Pad with zeros at the beginning (repeat first row)
            if len(X) > 0:
                padding = np.tile(X[0:1], (self.sequence_length - len(X), 1))
            else:
                padding = np.zeros((self.sequence_length - len(X), X.shape[1]))
            X_padded = np.vstack([padding, X])
            X_sequences = X_padded.reshape(1, self.sequence_length, X.shape[1])
            if y is not None:
                y_sequences = y[-1:] if len(y) > 0 else np.array([0.0])
            else:
                y_sequences = None
        else:
            X_sequences = []
            y_sequences = []
            
            # Create sliding window sequences
            for i in range(len(X) - self.sequence_length + 1):
                X_sequences.append(X[i:i+self.sequence_length])
                if y is not None:
                    # Use the target value at the end of the sequence
                    y_sequences.append(y[i+self.sequence_length-1])
            
            X_sequences = np.array(X_sequences)
            
            if y is not None:
                y_sequences = np.array(y_sequences)
        
        # Ensure proper shape
        if len(X_sequences.shape) != 3:
            raise ValueError(f"Expected 3D sequences, got shape {X_sequences.shape}")
        
        if X_sequences.shape[1] != self.sequence_length:
            raise ValueError(f"Sequence length mismatch: expected {self.sequence_length}, got {X_sequences.shape[1]}")
        
        if y is not None:
            return X_sequences, y_sequences
        
        return X_sequences, None
    
    def train(self, X_train, y_train, X_val=None, y_val=None, 
              epochs=50, batch_size=32, verbose=1):
        """Train the LSTM model"""
        # Convert to numpy arrays if needed
        X_train = np.array(X_train)
        y_train = np.array(y_train)
        
        # Store original shape for feature detection
        original_X_shape = X_train.shape
        
        # Convert 2D input to 3D sequences FIRST, before building model
        if len(X_train.shape) == 2:
            print(f"[LSTM] Converting 2D input shape {X_train.shape} to 3D sequences...")
            X_train, y_train = self._create_sequences(X_train, y_train)
            print(f"[LSTM] After conversion: X_train shape = {X_train.shape}, y_train shape = {y_train.shape}")
            
            if X_val is not None:
                X_val = np.array(X_val)
                y_val = np.array(y_val) if y_val is not None else None
                if len(X_val.shape) == 2:
                    X_val, y_val = self._create_sequences(X_val, y_val)
        
        # Now detect features from the converted 3D data and rebuild model if needed
        # Always rebuild to ensure correct shape
        if len(X_train.shape) == 3:
            detected_n_features = X_train.shape[2]
            detected_sequence_length = X_train.shape[1]
        elif len(X_train.shape) == 2:
            # Fallback (shouldn't happen after conversion)
            detected_n_features = X_train.shape[1]
            detected_sequence_length = self.sequence_length
        else:
            detected_n_features = self.n_features
            detected_sequence_length = self.sequence_length
        
        # Update parameters if different
        if detected_n_features != self.n_features:
            print(f"[LSTM] Updating n_features from {self.n_features} to {detected_n_features}")
            self.n_features = detected_n_features
        
        if detected_sequence_length != self.sequence_length:
            print(f"[LSTM] Updating sequence_length from {self.sequence_length} to {detected_sequence_length}")
            self.sequence_length = detected_sequence_length
        
        # Always rebuild model to ensure correct input shape
        print(f"[LSTM] Building model with sequence_length={self.sequence_length}, n_features={self.n_features}")
        self.model = None  # Clear any existing model
        self.build_model()
        
        # Validate shapes before training
        if len(X_train.shape) != 3:
            raise ValueError(f"X_train must be 3D (samples, timesteps, features), got shape {X_train.shape}")
        
        if X_train.shape[1] != self.sequence_length:
            raise ValueError(f"X_train sequence length mismatch: expected {self.sequence_length}, got {X_train.shape[1]}")
        
        if X_train.shape[2] != self.n_features:
            raise ValueError(f"X_train feature count mismatch: expected {self.n_features}, got {X_train.shape[2]}")
        
        if len(y_train) != len(X_train):
            raise ValueError(f"y_train length mismatch: X_train has {len(X_train)} samples, y_train has {len(y_train)}")
        
        # Ensure we have enough samples (reduce batch_size if needed)
        if len(X_train) < batch_size:
            print(f"[LSTM] Warning: Only {len(X_train)} samples available, reducing batch_size from {batch_size} to {len(X_train)}")
            batch_size = len(X_train)
        
        callbacks = [
            EarlyStopping(
                monitor='val_loss' if X_val is not None else 'loss',
                patience=10,
                restore_best_weights=True
            )
        ]
        
        validation_data = (X_val, y_val) if X_val is not None else None
        
        print(f"[LSTM] Starting training with X_train shape: {X_train.shape}, batch_size: {batch_size}")
        print(f"[LSTM] Model input shape expected: (None, {self.sequence_length}, {self.n_features})")
        print(f"[LSTM] Actual X_train shape: {X_train.shape}")
        
        # Double-check the model input shape
        model_input_shape = self.model.input_shape
        print(f"[LSTM] Model input_shape: {model_input_shape}")
        
        try:
            history = self.model.fit(
                X_train, y_train,
                validation_data=validation_data,
                epochs=epochs,
                batch_size=batch_size,
                verbose=verbose,
                callbacks=callbacks
            )
        except Exception as e:
            print(f"[LSTM] Training error: {str(e)}")
            print(f"[LSTM] X_train shape: {X_train.shape}, dtype: {X_train.dtype}")
            print(f"[LSTM] y_train shape: {y_train.shape}, dtype: {y_train.dtype}")
            print(f"[LSTM] Model input_shape: {self.model.input_shape}")
            raise
        
        self.is_trained = True
        return history
    
    def predict(self, X):
        """Make predictions"""
        if not self.is_trained:
            raise ValueError("Model must be trained before prediction")
        
        # Convert 2D input to 3D sequences if needed
        if len(X.shape) == 2:
            X_seq, _ = self._create_sequences(X)
            if len(X_seq) == 0:
                # If we can't create sequences, pad the input
                # Pad with zeros to create at least one sequence
                if len(X) < self.sequence_length:
                    padding = np.zeros((self.sequence_length - len(X), X.shape[1]))
                    X_padded = np.vstack([padding, X])
                    X_seq = X_padded.reshape(1, self.sequence_length, X.shape[1])
                else:
                    # Use the last sequence_length samples
                    X_seq = X[-self.sequence_length:].reshape(1, self.sequence_length, X.shape[1])
            X = X_seq
        
        predictions = self.model.predict(X, verbose=0)
        
        if self.model_type == 'health':
            return predictions.flatten()
        else:  # RUL
            return np.maximum(predictions.flatten(), 0)  # Ensure non-negative
    
    def evaluate(self, X, y):
        """Evaluate model performance"""
        if not self.is_trained:
            raise ValueError("Model must be trained before evaluation")
        
        # Convert 2D input to 3D sequences if needed
        if len(X.shape) == 2:
            X_seq, y_seq = self._create_sequences(X, y)
            if len(X_seq) > 0:
                X = X_seq
                y = y_seq
            else:
                # If we can't create sequences, pad the input
                if len(X) < self.sequence_length:
                    padding = np.zeros((self.sequence_length - len(X), X.shape[1]))
                    X_padded = np.vstack([padding, X])
                    X = X_padded.reshape(1, self.sequence_length, X.shape[1])
                    y = y[-1:] if len(y) > 0 else y
                else:
                    X = X[-self.sequence_length:].reshape(1, self.sequence_length, X.shape[1])
                    y = y[-1:] if len(y) > 0 else y
        
        y_pred = self.predict(X)
        
        # Ensure y_pred and y have the same length
        min_len = min(len(y_pred), len(y))
        y_pred = y_pred[:min_len]
        y = y[:min_len]
        
        if self.model_type == 'health':
            # Convert to binary for classification metrics
            y_pred_binary = (y_pred >= 0.5).astype(int)
            y_binary = (y >= 0.5).astype(int)
            
            from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score
            
            metrics = {
                'accuracy': accuracy_score(y_binary, y_pred_binary),
                'precision': precision_score(y_binary, y_pred_binary, zero_division=0),
                'recall': recall_score(y_binary, y_pred_binary, zero_division=0),
                'f1_score': f1_score(y_binary, y_pred_binary, zero_division=0),
                'mse': mean_squared_error(y, y_pred),
                'mae': mean_absolute_error(y, y_pred)
            }
        else:  # RUL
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
        self.model.save(filepath)
    
    def load(self, filepath):
        """Load model from file"""
        self.model = load_model(filepath)
        self.is_trained = True
        return self
