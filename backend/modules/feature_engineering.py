import pandas as pd
import numpy as np

def create_features(df, window_size=10):
    """
    Create additional features from sensor data
    
    Args:
        df: DataFrame with sensor readings
        window_size: Size of rolling window for statistics
    """
    df = df.copy()
    
    # Ensure data is sorted by timestamp
    if 'timestamp' in df.columns:
        df = df.sort_values('timestamp')
    
    # Rolling statistics
    numeric_cols = ['temperature', 'vibration', 'pressure']
    if 'humidity' in df.columns:
        numeric_cols.append('humidity')
    if 'rpm' in df.columns:
        numeric_cols.append('rpm')
    
    for col in numeric_cols:
        if col in df.columns:
            # Rolling mean
            df[f'{col}_mean_{window_size}'] = df[col].rolling(window=window_size, min_periods=1).mean()
            
            # Rolling std
            df[f'{col}_std_{window_size}'] = df[col].rolling(window=window_size, min_periods=1).std()
            
            # Rolling max
            df[f'{col}_max_{window_size}'] = df[col].rolling(window=window_size, min_periods=1).max()
            
            # Rolling min
            df[f'{col}_min_{window_size}'] = df[col].rolling(window=window_size, min_periods=1).min()
            
            # Rate of change
            df[f'{col}_diff'] = df[col].diff()
            df[f'{col}_pct_change'] = df[col].pct_change()
    
    # Cross-features
    if 'temperature' in df.columns and 'pressure' in df.columns:
        df['temp_pressure_ratio'] = df['temperature'] / (df['pressure'] + 1e-6)
    
    if 'vibration' in df.columns and 'rpm' in df.columns:
        df['vib_rpm_ratio'] = df['vibration'] / (df['rpm'] + 1e-6)
    
    # Time-based features
    if 'timestamp' in df.columns:
        df['hour'] = pd.to_datetime(df['timestamp']).dt.hour
        df['day_of_week'] = pd.to_datetime(df['timestamp']).dt.dayofweek
        df['day_of_month'] = pd.to_datetime(df['timestamp']).dt.day
        
        # Cyclical encoding for time features
        df['hour_sin'] = np.sin(2 * np.pi * df['hour'] / 24)
        df['hour_cos'] = np.cos(2 * np.pi * df['hour'] / 24)
        df['day_sin'] = np.sin(2 * np.pi * df['day_of_week'] / 7)
        df['day_cos'] = np.cos(2 * np.pi * df['day_of_week'] / 7)
    
    # Fill NaN values created by rolling operations
    df = df.bfill().ffill().fillna(0)
    
    return df

def create_sequences(data, sequence_length=60, target_col=None):
    """
    Create sequences for LSTM/RNN models
    
    Args:
        data: DataFrame or numpy array
        sequence_length: Length of each sequence
        target_col: Column name for target (if None, uses last column)
    """
    if isinstance(data, pd.DataFrame):
        if target_col:
            X = data.drop(columns=[target_col]).values
            y = data[target_col].values
        else:
            X = data.values
            y = None
    else:
        X = data
        y = None
    
    X_sequences = []
    y_sequences = []
    
    for i in range(len(X) - sequence_length + 1):
        X_sequences.append(X[i:i+sequence_length])
        if y is not None:
            y_sequences.append(y[i+sequence_length-1])
    
    X_sequences = np.array(X_sequences)
    
    if y is not None:
        y_sequences = np.array(y_sequences)
        return X_sequences, y_sequences
    
    return X_sequences
