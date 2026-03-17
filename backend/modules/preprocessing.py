import pandas as pd
import numpy as np
from sklearn.preprocessing import StandardScaler, MinMaxScaler, RobustScaler
from sklearn.impute import SimpleImputer

class DataPreprocessor:
    """Data preprocessing pipeline"""
    
    def __init__(self, scaler_type='standard', handle_missing='mean'):
        """
        Initialize preprocessor
        
        Args:
            scaler_type: 'standard', 'minmax', or 'robust'
            handle_missing: 'mean', 'median', or 'drop'
        """
        self.scaler_type = scaler_type
        self.handle_missing = handle_missing
        
        if scaler_type == 'standard':
            self.scaler = StandardScaler()
        elif scaler_type == 'minmax':
            self.scaler = MinMaxScaler()
        elif scaler_type == 'robust':
            self.scaler = RobustScaler()
        else:
            raise ValueError(f"Unknown scaler type: {scaler_type}")
        
        if handle_missing in ['mean', 'median']:
            self.imputer = SimpleImputer(strategy=handle_missing)
        else:
            self.imputer = None
        
        self.feature_columns = None
        self.is_fitted = False
    
    def fit(self, df, feature_columns=None):
        """Fit the preprocessor on training data"""
        if feature_columns is None:
            # Default feature columns
            feature_columns = ['temperature', 'vibration', 'pressure']
            # Add optional columns if they exist
            optional_cols = ['humidity', 'rpm']
            for col in optional_cols:
                if col in df.columns:
                    feature_columns.append(col)
        
        self.feature_columns = [col for col in feature_columns if col in df.columns]
        
        if not self.feature_columns:
            raise ValueError("No valid feature columns found")
        
        X = df[self.feature_columns].copy()
        
        # Handle missing values
        if self.imputer:
            X = pd.DataFrame(
                self.imputer.fit_transform(X),
                columns=self.feature_columns,
                index=X.index
            )
        else:
            X = X.dropna()
        
        # Fit scaler
        self.scaler.fit(X)
        self.is_fitted = True
        
        return self
    
    def transform(self, df):
        """Transform data using fitted preprocessor"""
        if not self.is_fitted:
            raise ValueError("Preprocessor must be fitted before transform")
        
        X = df[self.feature_columns].copy()
        
        # Handle missing values
        if self.imputer:
            X = pd.DataFrame(
                self.imputer.transform(X),
                columns=self.feature_columns,
                index=X.index
            )
        else:
            X = X.dropna()
            if len(X) == 0:
                raise ValueError("No valid data after dropping missing values")
        
        # Scale
        X_scaled = pd.DataFrame(
            self.scaler.transform(X),
            columns=self.feature_columns,
            index=X.index
        )
        
        return X_scaled.values
    
    def fit_transform(self, df, feature_columns=None):
        """Fit and transform in one step"""
        return self.fit(df, feature_columns).transform(df)

def preprocess_data(df, feature_columns=None, scaler_type='standard'):
    """Simple preprocessing function for backward compatibility"""
    preprocessor = DataPreprocessor(scaler_type=scaler_type)
    return preprocessor.fit_transform(df, feature_columns)
