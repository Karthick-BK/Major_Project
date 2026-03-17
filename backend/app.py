from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from flask_jwt_extended import JWTManager, jwt_required, get_jwt_identity
from datetime import datetime, timedelta, timezone
import numpy as np
import os
import sys
import threading
import time
import random
import joblib
import webbrowser

# Add parent directory to path for imports
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from config import Config
from models import db, User, Equipment, MaintenanceTask, Alert, SensorReading, Prediction, ModelMetrics
from auth import register_user, authenticate_user
from modules.data_loader import load_data, load_data_from_db, generate_sample_data, load_elgi_data
from modules.preprocessing import DataPreprocessor
try:
    from modules.realistic_equipment_data import EQUIPMENT_CONFIGS, generate_realistic_sensor_data, generate_all_equipment_data
except ImportError:
    EQUIPMENT_CONFIGS = {}
    generate_realistic_sensor_data = None
    generate_all_equipment_data = None
from modules.feature_engineering import create_features
from modules.prediction import get_pipeline
from modules.ml_models import HealthPredictor, RULPredictor, create_synthetic_labels, create_synthetic_rul
from modules.anomaly_detection import AnomalyDetector

# ==================== App Initialization ====================

FRONTEND_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'frontend')
app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path='')
app.config.from_object(Config)
# Configure CORS with explicit settings
CORS(app, resources={
    r"/api/*": {
        "origins": "*",
        "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        "allow_headers": ["Content-Type", "Authorization", "Accept"],
        "supports_credentials": False
    },
    r"/health": {
        "origins": "*",
        "methods": ["GET", "OPTIONS"],
        "allow_headers": ["Content-Type", "Authorization", "Accept"]
    }
})

jwt = JWTManager(app)

db.init_app(app)

with app.app_context():
    db.create_all()

# ==================== Static File Serving ====================

@app.route('/')
def serve_index():
    static_folder = app.static_folder
    if not static_folder:
        return jsonify({'error': 'Static folder not configured'}), 500
    return send_from_directory(static_folder, 'index.html')
 
@app.route('/<path:path>')
def serve_static(path):
    # Don't intercept API routes
    if path.startswith('api/') or path == 'health':
        return jsonify({'error': 'Not found'}), 404
    static_folder = app.static_folder
    if not static_folder:
        return jsonify({'error': 'Static folder not configured'}), 500
    try:
        return send_from_directory(static_folder, path)
    except Exception:
        return send_from_directory(static_folder, 'index.html')

# ==================== Real-Time Simulator ====================

try:
    from modules.simulator import EquipmentSimulator
except ImportError:
    EquipmentSimulator = None

simulator = None
init_progress = {
    'status': 'starting',
    'percentage': 0,
    'message': 'System initializing...'
}

def background_data_generator():
    """Generates sensor data in background to simulate live equipment."""
    global simulator
    print("[SIMULATOR] Starting background data generator...")
    
    max_wait_time = 60  # Maximum 60 seconds to wait for equipment
    wait_start = time.time()
    
    with app.app_context():
        if not EquipmentSimulator:
            print("[SIMULATOR] Error: EquipmentSimulator class missing.")
            return

        print("[SIMULATOR] Waiting for equipment to be seeded in DB...")
        equipment_list = []
        while not equipment_list:
            try:
                equipment_list = Equipment.query.filter_by(is_active=True).all()
                if not equipment_list:
                    elapsed = time.time() - wait_start
                    if elapsed > max_wait_time:
                        print(f"[SIMULATOR] Timeout: No equipment found after {max_wait_time}s. Retrying in 10s...")
                        time.sleep(10)
                        wait_start = time.time()  # Reset timer for retry
                    else:
                        time.sleep(2)
            except Exception as e:
                print(f"[SIMULATOR] DB error while waiting: {e}")
                import traceback
                traceback.print_exc()
                time.sleep(5)
        
        configs = {}
        for eq in equipment_list:
            configs[eq.id] = {
                'normal_temp_range': (eq.min_temp, eq.max_temp),
                'normal_vib_range': (eq.min_vib, eq.max_vib),
                'normal_pressure_range': (eq.min_press, eq.max_press),
                'normal_rpm': eq.normal_rpm
            }
        
        if not configs:
            print("[SIMULATOR] No equipment configurations found. Simulator will retry when equipment is available.")
            time.sleep(10)
            return
        
        print(f"[SIMULATOR] Starting with {len(configs)} equipment units.")
        simulator = EquipmentSimulator(configs)
        loop_count = 0
        consecutive_errors = 0
        max_consecutive_errors = 10
        initial_predictions_generated = False
        
        def generate_predictions_for_all_equipment():
            """Helper function to generate predictions for all equipment"""
            try:
                import pandas as pd
                pipeline = get_pipeline()
                predictions_generated = 0
                for eq_id in configs.keys():
                    recent = SensorReading.query.filter_by(equipment_id=eq_id)\
                        .order_by(SensorReading.timestamp.desc()).limit(10).all()
                    if len(recent) < 3:  # Need at least 3 readings
                        continue
                    df = pd.DataFrame([r.to_dict() for r in recent])
                    preds = pipeline.predict_all(df, use_lstm=False)
                    prediction = Prediction(
                        equipment_id=eq_id,
                        health_score=float(preds['health_scores'][0]),
                        health_status=preds['health_status'][0],
                        rul=float(preds['rul'][0]) if preds.get('rul') else None,
                        anomaly_score=float(preds['anomaly_scores'][0]),
                        is_anomaly=bool(preds['is_anomaly'][0]),
                        model_used='ensemble'
                    )
                    db.session.add(prediction)
                    predictions_generated += 1
                if predictions_generated > 0:
                    db.session.commit()
                    print(f"[SIMULATOR] Generated {predictions_generated} initial predictions")
                return predictions_generated > 0
            except Exception as pred_err:
                print(f"[SIMULATOR] Prediction error: {pred_err}")
                import traceback
                traceback.print_exc()
                db.session.rollback()  
                return False
        
        while True:
            try:
                readings_data = simulator.update_all()
                
                if not readings_data:
                    print("[SIMULATOR] Warning: No readings generated. Retrying...")
                    time.sleep(2)
                    continue
                
                for r_data in readings_data:
                    reading = SensorReading(
                        equipment_id=r_data['equipment_id'],
                        temperature=r_data['temperature'],
                        
                        vibration=r_data['vibration'],
                        pressure=r_data['pressure'],
                        humidity=r_data['humidity'],
                        rpm=r_data['rpm'],
                        timestamp=r_data['timestamp']
                    )
                    db.session.add(reading)
                
                db.session.commit()
                loop_count += 1
                consecutive_errors = 0  # Reset error counter on success
                
                # Generate initial predictions as soon as we have enough data (at least 3 readings per equipment)
                # Try on first loop, then retry every 2 loops until successful
                if not initial_predictions_generated:
                    if generate_predictions_for_all_equipment():
                        initial_predictions_generated = True
                    elif loop_count >= 3:
                        # If we've tried 3 times and still no predictions, mark as attempted
                        # This prevents infinite retries if models aren't trained yet
                        initial_predictions_generated = True
                        print("[SIMULATOR] Initial predictions not yet available (models may still be training)")
                
                # Run predictions every 60 seconds (every 12th loop at 5s interval)
                if loop_count % 12 == 0:
                    generate_predictions_for_all_equipment()
                
                # Cleanup old data (keep last 24h) every 5 minutes (every 60th loop at 5s interval)
                if loop_count % 60 == 0:
                    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
                    SensorReading.query.filter(SensorReading.timestamp < cutoff).delete()
                    Prediction.query.filter(Prediction.timestamp < cutoff).delete()
                    db.session.commit()
                
            except Exception as e:
                consecutive_errors += 1
                print(f"[SIMULATOR] Error (consecutive: {consecutive_errors}): {e}")
                import traceback
                traceback.print_exc()
                db.session.rollback()
                
                # If too many consecutive errors, wait longer before retrying
                if consecutive_errors >= max_consecutive_errors:
                    print(f"[SIMULATOR] Too many consecutive errors ({consecutive_errors}). Waiting 30s before retry...")
                    time.sleep(30)
                    consecutive_errors = 0
                    # Try to reinitialize simulator if equipment list changed
                    try:
                        equipment_list = Equipment.query.filter_by(is_active=True).all()
                        if equipment_list:
                            configs = {}
                            for eq in equipment_list:
                                configs[eq.id] = {
                                    'normal_temp_range': (eq.min_temp, eq.max_temp),
                                    'normal_vib_range': (eq.min_vib, eq.max_vib),
                                    'normal_pressure_range': (eq.min_press, eq.max_press),
                                    'normal_rpm': eq.normal_rpm
                                }
                            if configs:
                                simulator = EquipmentSimulator(configs)
                                print(f"[SIMULATOR] Reinitialized with {len(configs)} equipment units.")
                    except Exception as reinit_err:
                        print(f"[SIMULATOR] Reinitialization error: {reinit_err}")
            
            time.sleep(5)  # 5 second update rate - smoother, less disruptive


# ==================== Auto-Init & Browser Launch ====================

def open_browser():
    """Opens the browser after a short delay to ensure server is up."""
    time.sleep(3)  # Increased delay for slower initializations
    url = "http://localhost:5000"
    print(f"[LAUNCHER] Opening {url}...")
    webbrowser.open(url)

def auto_initialize():
    """Auto-generate data and train models if none exist."""
    global init_progress
    print("[AUTO-INIT] Checking if initialization is needed...")
    init_progress['status'] = 'checking'
    init_progress['percentage'] = 5
    init_progress['message'] = 'Checking existing models...'
    
    with app.app_context():
        # Check if models exist
        model_dir = Config.MODEL_DIR
        os.makedirs(model_dir, exist_ok=True)
        os.makedirs(Config.DATA_DIR, exist_ok=True)
        
        health_model_exists = os.path.exists(os.path.join(model_dir, 'health_model.pkl'))
        rul_model_exists = os.path.exists(os.path.join(model_dir, 'rul_model.pkl'))
        
        # Step 0: Seed Equipment if empty
        if Equipment.query.count() == 0:
            print("[AUTO-INIT] Seeding equipment table...")
            for eq_id, config in EQUIPMENT_CONFIGS.items():
                eq = Equipment(
                    id=eq_id,
                    type=config['type'],
                    location=config['location'],
                    manufacturer=config['manufacturer'],
                    model=config['model'],
                    min_temp=config['normal_temp_range'][0],
                    max_temp=config['normal_temp_range'][1],
                    min_vib=config['normal_vib_range'][0],
                    max_vib=config['normal_vib_range'][1],
                    min_press=config['normal_pressure_range'][0],
                    max_press=config['normal_pressure_range'][1],
                    normal_rpm=config['normal_rpm'],
                    is_active=True  # Explicitly set to active
                )
                db.session.add(eq)
            db.session.commit()
            print(f"[AUTO-INIT] Seeded {len(EQUIPMENT_CONFIGS)} equipment units.")

        # Step 1: Seed Maintenance/Alerts if empty
        if MaintenanceTask.query.count() == 0:
            print("[AUTO-INIT] Seeding maintenance table...")
            eqs = Equipment.query.limit(2).all()
            for eq in eqs:
                task = MaintenanceTask(
                    equipment_id=eq.id,
                    type='preventive',
                    scheduled_date=datetime.now(timezone.utc) + timedelta(days=7),
                    description='Routine checkup'
                )
                db.session.add(task)
            db.session.commit()

        if Alert.query.count() == 0:
            print("[AUTO-INIT] Seeding alerts table...")
            eqs = Equipment.query.limit(1).all()
            for eq in eqs:
                alert = Alert(
                    equipment_id=eq.id,
                    severity='warning',
                    message='Elevated vibration levels detected'
                )
                db.session.add(alert)
            db.session.commit()

        if health_model_exists and rul_model_exists:
            print("[AUTO-INIT] Models already exist. Loading pipeline...")
            init_progress['status'] = 'loading'
            init_progress['percentage'] = 50
            init_progress['message'] = 'Loading existing models...'
            pipeline = get_pipeline()
            pipeline.load_models()
            init_progress['status'] = 'ready'
            init_progress['percentage'] = 100
            init_progress['message'] = 'System ready'
            print("[AUTO-INIT] Pipeline loaded. Ready to serve predictions.")
            return
        
        print("[AUTO-INIT] No trained models found. Starting auto-training...")
        init_progress['status'] = 'training'
        init_progress['percentage'] = 10
        init_progress['message'] = 'Starting auto-training...'
        
        # Step 1: Generate realistic data
        try:
            if generate_all_equipment_data:
                print("[AUTO-INIT] Generating realistic equipment data...")
                init_progress['percentage'] = 20
                init_progress['message'] = 'Generating realistic sensor data...' 

                df = generate_all_equipment_data(n_samples_per_equipment=500)
                data_path = os.path.join(Config.DATA_DIR, 'sensor_data.csv')
                df.to_csv(data_path, index=False)
                print(f"[AUTO-INIT] Generated {len(df)} samples for {df['equipment_id'].nunique()} equipment types.")
                
                # Store in DB
                init_progress['percentage'] = 30
                init_progress['message'] = 'Storing data in database...'
                for _, row in df.iterrows():
                    reading = SensorReading(
                        equipment_id=row['equipment_id'],
                        temperature=float(row['temperature']),
                        vibration=float(row['vibration']),
                        pressure=float(row['pressure']),
                        humidity=float(row.get('humidity', 0)),
                        rpm=float(row.get('rpm', 0)),
                        timestamp=datetime.fromisoformat(str(row['timestamp']))
                    )
                    db.session.add(reading)
                db.session.commit()
            else:
                print("[AUTO-INIT] Generating sample data (fallback)...")
                data_path = os.path.join(Config.DATA_DIR, 'sensor_data.csv')
                df = generate_sample_data(n_samples=2000, save_path=data_path)
            
            try:
                elgi_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'ELGi Data.xlsx')
                elgi_df = load_elgi_data(elgi_path)
                if not elgi_df.empty:
                    import pandas as pd
                    df = pd.concat([df, elgi_df], ignore_index=True)
                    print(f"[AUTO-INIT] Added {len(elgi_df)} ELGi samples to dataset.")
            except Exception as e:
                print(f"[AUTO-INIT] Warning: Could not load ELGi data: {e}")
                
        except Exception as e:
            print(f"[AUTO-INIT] Data generation error: {e}")
            return
        
        # Step 2: Train ML models
        try:
            print("[AUTO-INIT] Training ML models...")
            init_progress['percentage'] = 40
            init_progress['message'] = 'Feature engineering and preprocessing...'
            df = create_features(df)
            preprocessor = DataPreprocessor()
            X = preprocessor.fit_transform(df)
            
            # Save preprocessor
            preprocessor_path = os.path.join(model_dir, 'preprocessor.pkl')
            joblib.dump(preprocessor, preprocessor_path)
            
            # Train Health Model (XGBoost)
            init_progress['percentage'] = 50
            init_progress['message'] = 'Training Health Prediction model...'
            y_health, health_scores = create_synthetic_labels(X)
            health_model = HealthPredictor(model_type='xgboost')
            health_model.train(X, y_health)
            health_metrics = health_model.evaluate(X, y_health)
            health_model.save(os.path.join(model_dir, 'health_model.pkl'))
            print(f"[AUTO-INIT] Health model trained — Accuracy: {health_metrics['accuracy']:.4f}")
            
            # Save metrics to DB
            db.session.add(ModelMetrics(
                model_name='health_model', model_type='health',
                accuracy=health_metrics.get('accuracy'),
                precision=health_metrics.get('precision'),
                recall=health_metrics.get('recall'),
                f1_score=health_metrics.get('f1_score'),
                is_active=True
            ))
            
            # Train RUL Model (XGBoost)
            init_progress['percentage'] = 70
            init_progress['message'] = 'Training Remaining Useful Life model...'
            y_rul = create_synthetic_rul(X)
            rul_model = RULPredictor(model_type='xgboost')
            rul_model.train(X, y_rul)
            rul_metrics = rul_model.evaluate(X, y_rul)
            rul_model.save(os.path.join(model_dir, 'rul_model.pkl'))
            print(f"[AUTO-INIT] RUL model trained — MAE: {rul_metrics['mae']:.2f} hours")
            
            db.session.add(ModelMetrics(
                model_name='rul_model', model_type='rul',
                mse=rul_metrics.get('mse'),
                mae=rul_metrics.get('mae'),
                is_active=True
            ))
            
            # Train Anomaly Detector
            anomaly_detector = AnomalyDetector()
            anomaly_detector.fit(X)
            joblib.dump(anomaly_detector, os.path.join(model_dir, 'anomaly_detector.pkl'))
            print("[AUTO-INIT] Anomaly detector trained.")
            
            # Train LSTM if TensorFlow is available
            try:
                from modules.lstm_model import LSTMPredictor
                
                unique_labels = np.unique(y_health)
                if len(unique_labels) > 1:
                    lstm_health = LSTMPredictor(model_type='health')
                    lstm_health.train(X, y_health)
                    lstm_metrics = lstm_health.evaluate(X, y_health)
                    lstm_health.save(os.path.join(model_dir, 'lstm_health_model.pkl'))
                    print(f"[AUTO-INIT] LSTM Health model trained — Accuracy: {lstm_metrics.get('accuracy', 0):.4f}")
                    
                    db.session.add(ModelMetrics(
                        model_name='lstm_health_model', model_type='health',
                        accuracy=lstm_metrics.get('accuracy'),
                        is_active=True
                    ))
                
                lstm_rul = LSTMPredictor(model_type='rul')
                lstm_rul.train(X, y_rul)
                lstm_rul_metrics = lstm_rul.evaluate(X, y_rul)
                lstm_rul.save(os.path.join(model_dir, 'lstm_rul_model.pkl'))
                print(f"[AUTO-INIT] LSTM RUL model trained — MAE: {lstm_rul_metrics.get('mae', 0):.2f}")
                
                db.session.add(ModelMetrics(
                    model_name='lstm_rul_model', model_type='rul',
                    mse=lstm_rul_metrics.get('mse'),
                    is_active=True
                ))
            except ImportError:
                print("[AUTO-INIT] TensorFlow not available — LSTM models skipped.")
            except Exception as e:
                print(f"[AUTO-INIT] LSTM training error (non-critical): {e}")
            
            db.session.commit()
            
            # Load pipeline
            init_progress['status'] = 'ready'
            init_progress['percentage'] = 100
            init_progress['message'] = 'System fully initialized and ready'
            pipeline = get_pipeline()
            pipeline.load_models()
            print("[AUTO-INIT] All models trained and loaded. System is ready!")
            
        except Exception as e:
            print(f"[AUTO-INIT] Training error: {e}")
            import traceback
            traceback.print_exc()

# ==================== Authentication Endpoints ====================

@app.route('/api/auth/register', methods=['POST'])
def register():
    try:
        data = request.get_json()
        username = data.get('username')
        email = data.get('email')
        password = data.get('password')
        
        if not all([username, email, password]):
            return jsonify({'error': 'Missing required fields'}), 400
        
        user, error = register_user(username, email, password)
        if error:
            return jsonify({'error': error}), 400
        
        if not user:
            return jsonify({'error': 'Failed to register user'}), 500
        
        return jsonify({'message': 'User registered successfully', 'user': user.to_dict()}), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/auth/login', methods=['POST'])
def login():
    try:
        data = request.get_json()
        username = data.get('username')
        password = data.get('password')
        
        if not all([username, password]):
            return jsonify({'error': 'Missing username or password'}), 400
        
        result, error = authenticate_user(username, password)
        if error:
            return jsonify({'error': error}), 401
        
        return jsonify(result), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ==================== Sensor Endpoints ====================

@app.route('/api/sensors', methods=['GET'])
@jwt_required(optional=True)
def get_sensors():
    try:
        equipment_id = request.args.get('equipment_id')
        limit = int(request.args.get('limit', 100))
        
        query = SensorReading.query
        if equipment_id:
            query = query.filter(SensorReading.equipment_id == equipment_id)
        
        readings = query.order_by(SensorReading.timestamp.desc()).limit(limit).all()
        return jsonify({'count': len(readings), 'data': [r.to_dict() for r in readings]}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/sensors', methods=['POST'])
@jwt_required(optional=True)
def add_sensor_reading():
    try:
        data = request.get_json()
        reading = SensorReading(
            equipment_id=data.get('equipment_id', 'EQ-1'),
            temperature=float(data['temperature']),
            vibration=float(data['vibration']),
            pressure=float(data['pressure']),
            humidity=float(data.get('humidity', 0)),
            rpm=float(data.get('rpm', 0)),
            timestamp=datetime.fromisoformat(data['timestamp']) if 'timestamp' in data else datetime.now(timezone.utc)
        )
        db.session.add(reading)
        db.session.commit()
        return jsonify({'message': 'Sensor reading added', 'data': reading.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

@app.route('/api/sensors/recent', methods=['GET'])
@jwt_required(optional=True)
def get_recent_sensors():
    try:
        hours = int(request.args.get('hours', 24))
        equipment_id = request.args.get('equipment_id')
        
        cutoff_time = datetime.now(timezone.utc) - timedelta(hours=hours)
        query = SensorReading.query.filter(SensorReading.timestamp >= cutoff_time)
        
        if equipment_id:
            query = query.filter(SensorReading.equipment_id == equipment_id)
        
        readings = query.order_by(SensorReading.timestamp.desc()).all()
        return jsonify({'count': len(readings), 'data': [r.to_dict() for r in readings]}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ==================== Prediction Endpoints ====================

@app.route('/api/predict', methods=['POST'])
@jwt_required(optional=True)
def predict():
    try:
        data = request.get_json()
        
        if 'sensor_data' in data:
            import pandas as pd
            df = pd.DataFrame(data['sensor_data'])
        elif 'sensor_id' in data:
            reading = SensorReading.query.get(data['sensor_id'])
            if not reading:
                return jsonify({'error': 'Sensor reading not found'}), 404
            import pandas as pd
            df = pd.DataFrame([reading.to_dict()])
        else:
            equipment_id = data.get('equipment_id', 'MOTOR-001')
            limit = data.get('limit', 10)
            df = load_data_from_db(db.session, SensorReading, limit=limit, equipment_id=equipment_id)
            
            if df.empty:
                data_path = os.path.join(Config.DATA_DIR, 'sensor_data.csv')
                if os.path.exists(data_path):
                    df = load_data(data_path)
                else:
                    return jsonify({'error': 'No sensor data found. Backend is initializing — please wait.'}), 404
        
        pipeline = get_pipeline()
        use_lstm = data.get('use_lstm', False)
        predictions = pipeline.predict_all(df, use_lstm=use_lstm)
        
        # Store prediction in DB (always store if we have equipment_id and data)
        equipment_id = data.get('equipment_id', 'MOTOR-001')
        if equipment_id and df is not None and not df.empty:
            try:
                # Get the most recent sensor reading for this equipment to link to
                recent_reading = SensorReading.query.filter_by(equipment_id=equipment_id)\
                    .order_by(SensorReading.timestamp.desc()).first()
                
                prediction = Prediction(
                    sensor_reading_id=recent_reading.id if recent_reading else None,
                    equipment_id=equipment_id,
                    timestamp=datetime.now(timezone.utc),
                    health_score=float(predictions['health_scores'][0]),
                    health_status=predictions['health_status'][0],
                    rul=float(predictions['rul'][0]) if predictions.get('rul') and len(predictions['rul']) > 0 else None,
                    anomaly_score=float(predictions['anomaly_scores'][0]),
                    is_anomaly=bool(predictions['is_anomaly'][0]),
                    model_used='lstm' if use_lstm else 'ensemble'
                )
                db.session.add(prediction)
                db.session.commit()
            except Exception as store_err:
                # Log but don't fail the request if storage fails
                print(f"[PREDICT] Could not store prediction: {store_err}")
                db.session.rollback()
        
        return jsonify(predictions), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/predictions', methods=['GET'])
@jwt_required(optional=True)
def get_predictions():
    try:
        equipment_id = request.args.get('equipment_id')
        limit = int(request.args.get('limit', 500))
        
        query = Prediction.query
        if equipment_id:
            query = query.filter(Prediction.equipment_id == equipment_id)
        
        # Order by timestamp ascending for chronological chart display
        predictions = query.order_by(Prediction.timestamp.asc()).limit(limit).all()
        
        result = {
            'count': len(predictions),
            'data': [p.to_dict() for p in predictions]
        }
        
        print(f"[API] Returning {len(predictions)} predictions for equipment_id={equipment_id}")
        return jsonify(result), 200
    except Exception as e:
        import traceback
        print(f"[API] Error in get_predictions: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

# ==================== Machine Analysis Endpoint ====================

@app.route('/api/analyze', methods=['POST'])
@jwt_required(optional=True)
def analyze_machine():
    """
    Core analysis flow: User enters sensor values for a machine →
    Model analyzes them → Returns RUL, health score, and warning alerts.
    """
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No data provided'}), 400

        # Extract sensor values
        equipment_id = data.get('equipment_id', 'MOTOR-001')
        temperature = float(data.get('temperature', 0))
        vibration = float(data.get('vibration', 0))
        pressure = float(data.get('pressure', 0))
        humidity = float(data.get('humidity', 0))
        rpm = float(data.get('rpm', 0))

        # Validate required fields
        if temperature == 0 and vibration == 0 and pressure == 0:
            return jsonify({'error': 'Please provide at least temperature, vibration, and pressure values'}), 400

        # Step 1: Store the sensor reading in DB
        reading = SensorReading(
            equipment_id=equipment_id,
            temperature=temperature,
            vibration=vibration,
            pressure=pressure,
            humidity=humidity,
            rpm=rpm,
            timestamp=datetime.now(timezone.utc)
        )
        db.session.add(reading)
        db.session.commit()

        # Step 2: Run prediction through the ML pipeline
        import pandas as pd
        sensor_df = pd.DataFrame([{
            'equipment_id': equipment_id,
            'temperature': temperature,
            'vibration': vibration,
            'pressure': pressure,
            'humidity': humidity,
            'rpm': rpm,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }])

        pipeline = get_pipeline()
        use_lstm = data.get('use_lstm', False)
        predictions = pipeline.predict_all(sensor_df, use_lstm=use_lstm)

        health_score = float(predictions['health_scores'][0])
        health_status = predictions['health_status'][0]
        rul_hours = float(predictions['rul'][0]) if predictions['rul'] is not None and len(predictions['rul']) > 0 else 0
        anomaly_score = float(predictions['anomaly_scores'][0])
        is_anomaly = bool(predictions['is_anomaly'][0])

        # Step 3: Store prediction in DB
        prediction = Prediction(
            sensor_reading_id=reading.id,
            equipment_id=equipment_id,
            health_score=health_score,
            health_status=health_status,
            rul=rul_hours,
            anomaly_score=anomaly_score,
            is_anomaly=is_anomaly,
            model_used='lstm' if use_lstm else 'ensemble'
        )
        db.session.add(prediction)

        # Step 4: Generate warning alerts based on analysis
        alerts = []
        db_alerts = []

        # Get equipment thresholds
        equipment = Equipment.query.get(equipment_id)
        if equipment:
            eq_min_temp = equipment.min_temp or 40
            eq_max_temp = equipment.max_temp or 70
            eq_min_vib = equipment.min_vib or 0.2
            eq_max_vib = equipment.max_vib or 0.5
            eq_min_press = equipment.min_press or 0
            eq_max_press = equipment.max_press or 100
            eq_normal_rpm = equipment.normal_rpm or 1500
        else:
            eq_min_temp, eq_max_temp = 40, 70
            eq_min_vib, eq_max_vib = 0.2, 0.5
            eq_min_press, eq_max_press = 0, 100
            eq_normal_rpm = 1500

        # Alert: Health Score
        if health_score < 0.4:
            alert_msg = f'CRITICAL: Health score is dangerously low at {health_score*100:.1f}%. Immediate maintenance required!'
            alerts.append({'severity': 'critical', 'message': alert_msg, 'type': 'health'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='critical', message=alert_msg))
        elif health_score < 0.7:
            alert_msg = f'WARNING: Health score is declining at {health_score*100:.1f}%. Schedule maintenance soon.'
            alerts.append({'severity': 'warning', 'message': alert_msg, 'type': 'health'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='warning', message=alert_msg))

        # Alert: RUL
        if rul_hours < 100:
            alert_msg = f'CRITICAL: Remaining Useful Life is only {rul_hours:.0f} hours. Machine failure is imminent!'
            alerts.append({'severity': 'critical', 'message': alert_msg, 'type': 'rul'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='critical', message=alert_msg))
        elif rul_hours < 200:
            alert_msg = f'WARNING: Remaining Useful Life is {rul_hours:.0f} hours. Plan for maintenance.'
            alerts.append({'severity': 'warning', 'message': alert_msg, 'type': 'rul'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='warning', message=alert_msg))

        # Alert: Anomaly
        if is_anomaly:
            alert_msg = f'ALERT: Anomaly detected! Anomaly score: {anomaly_score:.3f}. Investigate immediately.'
            alerts.append({'severity': 'critical', 'message': alert_msg, 'type': 'anomaly'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='critical', message=alert_msg))

        # Alert: Temperature
        if temperature > eq_max_temp * 1.2:
            alert_msg = f'CRITICAL: Temperature ({temperature:.1f}°C) far exceeds safe limit ({eq_max_temp:.1f}°C)!'
            alerts.append({'severity': 'critical', 'message': alert_msg, 'type': 'temperature'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='critical', message=alert_msg))
        elif temperature > eq_max_temp:
            alert_msg = f'WARNING: Temperature ({temperature:.1f}°C) exceeds normal range (max: {eq_max_temp:.1f}°C).'
            alerts.append({'severity': 'warning', 'message': alert_msg, 'type': 'temperature'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='warning', message=alert_msg))

        # Alert: Vibration
        if vibration > eq_max_vib * 1.5:
            alert_msg = f'CRITICAL: Vibration ({vibration:.3f}) far exceeds safe limit ({eq_max_vib:.3f})!'
            alerts.append({'severity': 'critical', 'message': alert_msg, 'type': 'vibration'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='critical', message=alert_msg))
        elif vibration > eq_max_vib:
            alert_msg = f'WARNING: Vibration ({vibration:.3f}) exceeds normal range (max: {eq_max_vib:.3f}).'
            alerts.append({'severity': 'warning', 'message': alert_msg, 'type': 'vibration'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='warning', message=alert_msg))

        # Alert: Pressure
        if eq_max_press > 0 and pressure > eq_max_press * 1.2:
            alert_msg = f'CRITICAL: Pressure ({pressure:.1f}) far exceeds safe limit ({eq_max_press:.1f})!'
            alerts.append({'severity': 'critical', 'message': alert_msg, 'type': 'pressure'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='critical', message=alert_msg))
        elif eq_max_press > 0 and pressure > eq_max_press:
            alert_msg = f'WARNING: Pressure ({pressure:.1f}) exceeds normal range (max: {eq_max_press:.1f}).'
            alerts.append({'severity': 'warning', 'message': alert_msg, 'type': 'pressure'})
            db_alerts.append(Alert(equipment_id=equipment_id, severity='warning', message=alert_msg))

        # Alert: RPM deviation
        if eq_normal_rpm > 0:
            rpm_deviation = abs(rpm - eq_normal_rpm) / eq_normal_rpm * 100
            if rpm_deviation > 30:
                alert_msg = f'CRITICAL: RPM ({rpm:.0f}) deviates {rpm_deviation:.1f}% from normal ({eq_normal_rpm:.0f} RPM)!'
                alerts.append({'severity': 'critical', 'message': alert_msg, 'type': 'rpm'})
                db_alerts.append(Alert(equipment_id=equipment_id, severity='critical', message=alert_msg))
            elif rpm_deviation > 15:
                alert_msg = f'WARNING: RPM ({rpm:.0f}) deviates {rpm_deviation:.1f}% from normal ({eq_normal_rpm:.0f} RPM).'
                alerts.append({'severity': 'warning', 'message': alert_msg, 'type': 'rpm'})
                db_alerts.append(Alert(equipment_id=equipment_id, severity='warning', message=alert_msg))

        # If all is good, add an info alert
        if len(alerts) == 0:
            alerts.append({'severity': 'info', 'message': 'All parameters are within normal operating range. Machine is healthy.', 'type': 'general'})

        # Save alerts to DB
        for db_alert in db_alerts:
            db.session.add(db_alert)
        db.session.commit()

        # Step 5: Determine overall machine status
        has_critical = any(a['severity'] == 'critical' for a in alerts)
        has_warning = any(a['severity'] == 'warning' for a in alerts)
        overall_status = 'critical' if has_critical else ('warning' if has_warning else 'good')

        # Step 6: Build a recommendation
        recommendations = []
        if health_score < 0.4:
            recommendations.append('Immediate shutdown and inspection recommended.')
        elif health_score < 0.7:
            recommendations.append('Schedule preventive maintenance within the next 48 hours.')
        
        if rul_hours < 100:
            recommendations.append(f'Machine has approximately {rul_hours:.0f} hours of remaining life. Plan replacement.')
        elif rul_hours < 200:
            recommendations.append(f'Machine has approximately {rul_hours:.0f} hours of remaining life. Order spare parts.')

        if is_anomaly:
            recommendations.append('Anomalous behavior detected. Inspect machine components for wear or damage.')

        if not recommendations:
            recommendations.append('Machine is operating normally. Continue regular monitoring schedule.')

        return jsonify({
            'success': True,
            'equipment_id': equipment_id,
            'input_values': {
                'temperature': temperature,
                'vibration': vibration,
                'pressure': pressure,
                'humidity': humidity,
                'rpm': rpm
            },
            'analysis': {
                'health_score': health_score,
                'health_status': health_status,
                'health_percentage': round(health_score * 100, 1),
                'rul_hours': round(rul_hours, 1),
                'rul_days': round(rul_hours / 24, 1),
                'anomaly_score': round(anomaly_score, 4),
                'is_anomaly': is_anomaly,
                'overall_status': overall_status,
                'model_used': 'LSTM' if use_lstm else 'XGBoost Ensemble'
            },
            'alerts': alerts,
            'recommendations': recommendations,
            'sensor_reading_id': reading.id,
            'prediction_id': prediction.id,
            'timestamp': datetime.now(timezone.utc).isoformat()
        }), 200

    except Exception as e:
        db.session.rollback()
        import traceback
        return jsonify({'error': str(e), 'traceback': traceback.format_exc()}), 500

# ==================== Analytics Endpoints ====================

@app.route('/api/analytics/health', methods=['GET'])
@jwt_required(optional=True)
def get_health_analytics():
    try:
        equipment_id = request.args.get('equipment_id')
        days = int(request.args.get('days', 30))
        
        cutoff_time = datetime.now(timezone.utc) - timedelta(days=days)
        query = Prediction.query.filter(Prediction.timestamp >= cutoff_time)
        
        if equipment_id:
            query = query.filter(Prediction.equipment_id == equipment_id)
        
        predictions = query.all()
        
        if not predictions:
            return jsonify({'average_health': 0, 'min_health': 0, 'max_health': 0, 'status_distribution': {}, 'total_predictions': 0}), 200
        
        health_scores = [p.health_score for p in predictions]
        status_counts = {}
        for p in predictions:
            status_counts[p.health_status] = status_counts.get(p.health_status, 0) + 1
        
        return jsonify({
            'average_health': sum(health_scores) / len(health_scores),
            'min_health': min(health_scores),
            'max_health': max(health_scores),
            'status_distribution': status_counts,
            'total_predictions': len(predictions)
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/analytics/rul', methods=['GET'])
@jwt_required(optional=True)
def get_rul_analytics():
    try:
        equipment_id = request.args.get('equipment_id')
        
        query = Prediction.query.filter(Prediction.rul.isnot(None))
        if equipment_id:
            query = query.filter(Prediction.equipment_id == equipment_id)
        
        predictions = query.order_by(Prediction.timestamp.desc()).limit(100).all()
        
        if not predictions:
            return jsonify({'average_rul': 0, 'min_rul': 0, 'max_rul': 0, 'current_rul': 0, 'total_predictions': 0}), 200
        
        rul_values = [p.rul for p in predictions]
        return jsonify({
            'average_rul': sum(rul_values) / len(rul_values),
            'min_rul': min(rul_values),
            'max_rul': max(rul_values),
            'current_rul': rul_values[0] if rul_values else None,
            'total_predictions': len(predictions)
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/analytics/anomalies', methods=['GET'])
@jwt_required(optional=True)
def get_anomaly_analytics():
    try:
        equipment_id = request.args.get('equipment_id')
        days = int(request.args.get('days', 30))
        
        cutoff_time = datetime.now(timezone.utc) - timedelta(days=days)
        query = Prediction.query.filter(Prediction.timestamp >= cutoff_time)
        
        if equipment_id:
            query = query.filter(Prediction.equipment_id == equipment_id)
        
        predictions = query.all()
        
        if not predictions:
            return jsonify({'total_anomalies': 0, 'anomaly_rate': 0, 'average_anomaly_score': 0}), 200
        
        anomalies = [p for p in predictions if p.is_anomaly]
        anomaly_scores = [p.anomaly_score for p in predictions]
        
        return jsonify({
            'total_anomalies': len(anomalies),
            'anomaly_rate': len(anomalies) / len(predictions),
            'average_anomaly_score': sum(anomaly_scores) / len(anomaly_scores) if anomaly_scores else 0
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/analytics/trends', methods=['GET'])
@jwt_required(optional=True)
def get_trends():
    try:
        equipment_id = request.args.get('equipment_id', 'MOTOR-001')
        days = int(request.args.get('days', 7))
        
        cutoff_time = datetime.now(timezone.utc) - timedelta(days=days)
        readings = SensorReading.query.filter(
            SensorReading.equipment_id == equipment_id,
            SensorReading.timestamp >= cutoff_time
        ).order_by(SensorReading.timestamp).all()
        
        if not readings:
            return jsonify({'error': 'No sensor data found for this equipment'}), 404
        
        return jsonify({
            'timestamps': [r.timestamp.isoformat() for r in readings],
            'temperature': [r.temperature for r in readings],
            'vibration': [r.vibration for r in readings],
            'pressure': [r.pressure for r in readings],
            'humidity': [r.humidity for r in readings] if readings[0].humidity else None,
            'rpm': [r.rpm for r in readings] if readings[0].rpm else None
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ==================== Model Training Endpoints ====================

@app.route('/api/models/train', methods=['POST'])
@jwt_required(optional=True)
def train_models():
    try:
        data = request.get_json() or {}
        model_type = data.get('model_type', 'all')
        use_realistic = data.get('realistic', True)
        
        data_path = os.path.join(Config.DATA_DIR, 'sensor_data.csv')
        if not os.path.exists(data_path) or use_realistic:
            if generate_all_equipment_data:
                df = generate_all_equipment_data(n_samples_per_equipment=500)
                df.to_csv(data_path, index=False)
            else:
                df = generate_sample_data(n_samples=2000, save_path=data_path)
        else:
            df = load_data(data_path)
            
        try:
            elgi_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'ELGi Data.xlsx')
            elgi_df = load_elgi_data(elgi_path)
            if not elgi_df.empty:
                import pandas as pd
                df = pd.concat([df, elgi_df], ignore_index=True)
                print(f"[TRAIN] Added {len(elgi_df)} ELGi samples to dataset.")
        except Exception as e:
            print(f"[TRAIN] Warning: Could not load ELGi data: {e}")
        
        df = create_features(df)
        preprocessor = DataPreprocessor()
        X = preprocessor.fit_transform(df)
        
        preprocessor_path = os.path.join(Config.MODEL_DIR, 'preprocessor.pkl')
        joblib.dump(preprocessor, preprocessor_path)
        
        results = {}
        
        if model_type in ['health', 'all']:
            y_health, _ = create_synthetic_labels(X)
            health_model = HealthPredictor(model_type='xgboost')
            health_model.train(X, y_health)
            metrics = health_model.evaluate(X, y_health)
            model_path = os.path.join(Config.MODEL_DIR, 'health_model.pkl')
            health_model.save(model_path)
            
            db.session.add(ModelMetrics(
                model_name='health_model', model_type='health',
                accuracy=metrics.get('accuracy'),
                precision=metrics.get('precision'),
                recall=metrics.get('recall'),
                f1_score=metrics.get('f1_score'),
                is_active=True
            ))
            results['health'] = {'metrics': metrics, 'model_path': model_path}
        
        if model_type in ['rul', 'all']:
            y_rul = create_synthetic_rul(X)
            rul_model = RULPredictor(model_type='xgboost')
            rul_model.train(X, y_rul)
            metrics = rul_model.evaluate(X, y_rul)
            model_path = os.path.join(Config.MODEL_DIR, 'rul_model.pkl')
            rul_model.save(model_path)
            
            db.session.add(ModelMetrics(
                model_name='rul_model', model_type='rul',
                mse=metrics.get('mse'), mae=metrics.get('mae'),
                is_active=True
            ))
            results['rul'] = {'metrics': metrics, 'model_path': model_path}
        
        if model_type in ['anomaly', 'all']:
            anomaly_detector = AnomalyDetector()
            anomaly_detector.fit(X)
            joblib.dump(anomaly_detector, os.path.join(Config.MODEL_DIR, 'anomaly_detector.pkl'))
        
        if model_type in ['lstm', 'all']:
            try:
                from modules.lstm_model import LSTMPredictor
                
                y_health, _ = create_synthetic_labels(X)
                unique_labels = np.unique(y_health)
                if len(unique_labels) > 1:
                    lstm_health = LSTMPredictor(model_type='health')
                    lstm_health.train(X, y_health)
                    metrics = lstm_health.evaluate(X, y_health)
                    model_path = os.path.join(Config.MODEL_DIR, 'lstm_health_model.pkl')
                    lstm_health.save(model_path)
                    db.session.add(ModelMetrics(
                        model_name='lstm_health_model', model_type='health',
                        accuracy=metrics.get('accuracy'), is_active=True
                    ))
                    results['lstm_health'] = {'metrics': metrics, 'model_path': model_path}
                
                y_rul = create_synthetic_rul(X)
                lstm_rul = LSTMPredictor(model_type='rul')
                lstm_rul.train(X, y_rul)
                metrics = lstm_rul.evaluate(X, y_rul)
                model_path = os.path.join(Config.MODEL_DIR, 'lstm_rul_model.pkl')
                lstm_rul.save(model_path)
                db.session.add(ModelMetrics(
                    model_name='lstm_rul_model', model_type='rul',
                    mse=metrics.get('mse'), is_active=True
                ))
                results['lstm_rul'] = {'metrics': metrics, 'model_path': model_path}
            except ImportError:
                results['lstm'] = {'error': 'TensorFlow not available'}
        
        db.session.commit()
        
        pipeline = get_pipeline()
        pipeline.load_models()
        
        return jsonify({
            'message': 'Models trained successfully',
            'results': results,
            'training_samples': len(X),
            'equipment_count': df['equipment_id'].nunique() if 'equipment_id' in df.columns else 1
        }), 200
    except Exception as e:
        db.session.rollback()
        import traceback
        return jsonify({'error': str(e), 'traceback': traceback.format_exc()}), 500

@app.route('/api/models/status', methods=['GET'])
@jwt_required(optional=True)
def get_model_status():
    try:
        model_dir = Config.MODEL_DIR
        models = {}
        for model_name in ['health_model.pkl', 'rul_model.pkl', 'lstm_health_model.pkl', 'lstm_rul_model.pkl']:
            model_path = os.path.join(model_dir, model_name)
            models[model_name] = {'exists': os.path.exists(model_path), 'path': model_path}
        return jsonify({'models': models}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ==================== NEW: Model Accuracy Endpoint ====================

@app.route('/api/models/accuracy', methods=['GET'])
@jwt_required(optional=True)
def get_model_accuracy():
    """Return real accuracy metrics for all trained models."""
    try:
        metrics = ModelMetrics.query.filter_by(is_active=True).order_by(ModelMetrics.training_date.desc()).all()
        
        result = {}
        seen = set()
        for m in metrics:
            if m.model_name not in seen:
                seen.add(m.model_name)
                result[m.model_name] = {
                    'model_type': m.model_type,
                    'accuracy': m.accuracy,
                    'precision': m.precision,
                    'recall': m.recall,
                    'f1_score': m.f1_score,
                    'mse': m.mse,
                    'mae': m.mae,
                    'trained_at': m.training_date.isoformat() if m.training_date else None
                }
        
        return jsonify(result), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/equipment/list', methods=['GET'])
@jwt_required(optional=True)
def get_equipment_list():
    """Return list of configured equipment."""
    try:
        equipment = Equipment.query.filter_by(is_active=True).all()
        return jsonify({'equipment': [e.to_dict() for e in equipment], 'count': len(equipment)}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/equipment', methods=['POST'])
@jwt_required(optional=True)
def add_equipment():
    """Add new equipment to the system."""
    try:
        data = request.get_json()
        if not data.get('id') or not data.get('type'):
            return jsonify({'error': 'ID and Type are required'}), 400
        
        # Check if already exists
        existing = Equipment.query.get(data['id'])
        if existing:
            return jsonify({'error': 'Equipment with this ID already exists'}), 400

        equipment = Equipment(
            id=data['id'],
            name=data.get('name'),
            type=data['type'],
            location=data.get('location'),
            manufacturer=data.get('manufacturer'),
            model=data.get('model'),
            installation_date=datetime.fromisoformat(data['installation_date']) if data.get('installation_date') else None,
            min_temp=data.get('min_temp', 40.0),
            max_temp=data.get('max_temp', 70.0),
            min_vib=data.get('min_vib', 0.2),
            max_vib=data.get('max_vib', 0.5),
            min_press=data.get('min_press', 0.0),
            max_press=data.get('max_press', 0.0),
            normal_rpm=data.get('normal_rpm', 1500.0)
        )
        db.session.add(equipment)
        db.session.commit()
        return jsonify({'message': 'Equipment added successfully', 'equipment': equipment.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

@app.route('/api/equipment/<id>', methods=['GET', 'PUT', 'DELETE'])
@jwt_required(optional=True)
def equipment_by_id(id):
    """Get, update, or delete equipment by ID."""
    try:
        equipment = Equipment.query.get(id)
        if not equipment:
            return jsonify({'error': 'Equipment not found'}), 404
        
        if request.method == 'GET':
            # Get equipment details with latest readings
            latest_reading = SensorReading.query.filter_by(equipment_id=id).order_by(SensorReading.timestamp.desc()).first()
            latest_prediction = Prediction.query.filter_by(equipment_id=id).order_by(Prediction.timestamp.desc()).first()
            
            equipment_dict = equipment.to_dict()
            if latest_reading:
                equipment_dict['latest_reading'] = latest_reading.to_dict()
            if latest_prediction:
                equipment_dict['latest_prediction'] = latest_prediction.to_dict()
            
            return jsonify(equipment_dict), 200
        
        elif request.method == 'PUT':
            # Update equipment
            data = request.get_json()
            if data.get('name'):
                equipment.name = data['name']
            if data.get('type'):
                equipment.type = data['type']
            if data.get('location'):
                equipment.location = data['location']
            if data.get('manufacturer'):
                equipment.manufacturer = data['manufacturer']
            if data.get('model'):
                equipment.model = data['model']
            if data.get('installation_date'):
                equipment.installation_date = datetime.fromisoformat(data['installation_date'])
            if 'min_temp' in data:
                equipment.min_temp = data['min_temp']
            if 'max_temp' in data:
                equipment.max_temp = data['max_temp']
            if 'min_vib' in data:
                equipment.min_vib = data['min_vib']
            if 'max_vib' in data:
                equipment.max_vib = data['max_vib']
            if 'min_press' in data:
                equipment.min_press = data['min_press']
            if 'max_press' in data:
                equipment.max_press = data['max_press']
            if 'normal_rpm' in data:
                equipment.normal_rpm = data['normal_rpm']
            
            db.session.commit()
            return jsonify({'message': 'Equipment updated successfully', 'equipment': equipment.to_dict()}), 200
        
        elif request.method == 'DELETE':
            # Delete (deactivate) equipment
            equipment.is_active = False
            db.session.commit()
            return jsonify({'message': 'Equipment deleted successfully'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

# ==================== Data Generation ====================

@app.route('/api/generate-data', methods=['POST'])
@jwt_required(optional=True)
def generate_data():
    try:
        data = request.get_json() or {}
        use_realistic = data.get('realistic', True)
        n_samples = data.get('n_samples', 1000)
        
        if use_realistic and generate_all_equipment_data:
            df = generate_all_equipment_data(n_samples_per_equipment=n_samples // 8)
            data_path = os.path.join(Config.DATA_DIR, 'sensor_data.csv')
            df.to_csv(data_path, index=False)
            
            for _, row in df.iterrows():
                reading = SensorReading(
                    equipment_id=row['equipment_id'],
                    temperature=float(row['temperature']),
                    vibration=float(row['vibration']),
                    pressure=float(row['pressure']),
                    humidity=float(row.get('humidity', 0)),
                    rpm=float(row.get('rpm', 0)),
                    timestamp=datetime.fromisoformat(str(row['timestamp']))
                )
                db.session.add(reading)
            db.session.commit()
        else:
            data_path = os.path.join(Config.DATA_DIR, 'sensor_data.csv')
            df = generate_sample_data(n_samples=n_samples, save_path=data_path)
        
        return jsonify({
            'message': f'Generated {len(df)} samples',
            'samples': len(df),
            'equipment_count': df['equipment_id'].nunique() if 'equipment_id' in df.columns else 1
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

# Maintenance Endpoints
@app.route('/api/maintenance/list', methods=['GET'])
@jwt_required(optional=True)
def get_maintenance_list():
    try:
        tasks = MaintenanceTask.query.all()
        return jsonify({'maintenance': [t.to_dict() for t in tasks], 'count': len(tasks)}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/maintenance', methods=['POST'])
@jwt_required(optional=True)
def add_maintenance():
    try:
        data = request.get_json()
        
        # Validate required fields
        if not data.get('equipment_id'):
            return jsonify({'error': 'equipment_id is required'}), 400
        if not data.get('type'):
            return jsonify({'error': 'type is required'}), 400
        if not data.get('scheduled_date'):
            return jsonify({'error': 'scheduled_date is required'}), 400
        
        # Parse scheduled_date - handle various formats
        scheduled_date_str = data['scheduled_date']
        try:
            # Remove 'Z' if present and try to parse
            if 'Z' in scheduled_date_str:
                scheduled_date_str = scheduled_date_str.replace('Z', '+00:00')
            elif '+' not in scheduled_date_str and scheduled_date_str.count('-') <= 2:
                # If no timezone info, assume UTC
                if 'T' in scheduled_date_str:
                    scheduled_date_str = scheduled_date_str + '+00:00'
                else:
                    scheduled_date_str = scheduled_date_str + 'T00:00:00+00:00'
            
            scheduled_date = datetime.fromisoformat(scheduled_date_str)
        except ValueError as ve:
            return jsonify({'error': f'Invalid date format: {data["scheduled_date"]}. Error: {str(ve)}'}), 400
        
        task = MaintenanceTask(
            equipment_id=data['equipment_id'],
            type=data['type'],
            scheduled_date=scheduled_date,
            description=data.get('description', '')
        )
        db.session.add(task)
        db.session.commit()
        return jsonify({'message': 'Maintenance scheduled', 'task': task.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@app.route('/api/maintenance/<int:id>', methods=['GET', 'PUT', 'DELETE'])
@jwt_required(optional=True)
def maintenance_by_id(id):
    """Get, update, or delete maintenance task by ID."""
    try:
        task = MaintenanceTask.query.get(id)
        if not task:
            return jsonify({'error': 'Task not found'}), 404
        
        if request.method == 'GET':
            return jsonify(task.to_dict()), 200
        
        elif request.method == 'PUT':
            # Update maintenance task
            data = request.get_json()
            if data.get('equipment_id'):
                task.equipment_id = data['equipment_id']
            if data.get('type'):
                task.type = data['type']
            if data.get('scheduled_date'):
                # Parse scheduled_date - handle various formats
                scheduled_date_str = data['scheduled_date']
                try:
                    if 'Z' in scheduled_date_str:
                        scheduled_date_str = scheduled_date_str.replace('Z', '+00:00')
                    elif '+' not in scheduled_date_str and scheduled_date_str.count('-') <= 2:
                        if 'T' in scheduled_date_str:
                            scheduled_date_str = scheduled_date_str + '+00:00'
                        else:
                            scheduled_date_str = scheduled_date_str + 'T00:00:00+00:00'
                    task.scheduled_date = datetime.fromisoformat(scheduled_date_str)
                except ValueError as ve:
                    return jsonify({'error': f'Invalid date format: {data["scheduled_date"]}. Error: {str(ve)}'}), 400
            if data.get('description') is not None:
                task.description = data['description']
            if data.get('status') is not None:
                task.status = data['status']
            if data.get('completed_date'):
                completed_date_str = data['completed_date']
                try:
                    if 'Z' in completed_date_str:
                        completed_date_str = completed_date_str.replace('Z', '+00:00')
                    elif '+' not in completed_date_str and completed_date_str.count('-') <= 2:
                        if 'T' in completed_date_str:
                            completed_date_str = completed_date_str + '+00:00'
                        else:
                            completed_date_str = completed_date_str + 'T00:00:00+00:00'
                    task.completed_date = datetime.fromisoformat(completed_date_str)
                except ValueError as ve:
                    return jsonify({'error': f'Invalid completed_date format: {data["completed_date"]}. Error: {str(ve)}'}), 400
            
            db.session.commit()
            return jsonify({'message': 'Maintenance task updated', 'task': task.to_dict()}), 200
        
        elif request.method == 'DELETE':
            db.session.delete(task)
            db.session.commit()
            return jsonify({'message': 'Maintenance task deleted'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

@app.route('/api/maintenance/history', methods=['GET'])
@jwt_required(optional=True)
def get_maintenance_history():
    """Get maintenance history (completed tasks)."""
    try:
        equipment_id = request.args.get('equipment_id')
        query = MaintenanceTask.query.filter(MaintenanceTask.status == 'completed')
        if equipment_id:
            query = query.filter_by(equipment_id=equipment_id)
        
        tasks = query.order_by(MaintenanceTask.completed_date.desc()).limit(100).all()
        return jsonify({'maintenance': [t.to_dict() for t in tasks], 'count': len(tasks)}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# Alert Endpoints
@app.route('/api/alerts/list', methods=['GET'])
@jwt_required(optional=True)
def get_alerts_list():
    try:
        alerts = Alert.query.filter_by(is_active=True).all()

        # region agent log
        try:
            import json as _json
            from datetime import datetime as _dt
            log_payload = {
                "id": f"log_alerts_{int(_dt.utcnow().timestamp()*1000)}",
                "timestamp": int(_dt.utcnow().timestamp()*1000),
                "location": "app.py:get_alerts_list",
                "message": "Alerts list fetched",
                "data": {
                    "count": len(alerts),
                },
                "runId": "initial",
                "hypothesisId": "alerts-endpoint"
            }
            with open(r'd:\Major Project\Project\predictive_maintenance_project\.cursor\debug.log', 'a', encoding='utf-8') as f:
                f.write(_json.dumps(log_payload) + "\n")
        except Exception:
            # Avoid breaking the endpoint if logging fails
            pass
        # endregion agent log

        return jsonify({'alerts': [a.to_dict() for a in alerts], 'count': len(alerts)}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/alerts/<int:id>', methods=['GET', 'PUT', 'DELETE'])
@jwt_required(optional=True)
def alert_by_id(id):
    """Get, update, or delete alert by ID."""
    try:
        alert = Alert.query.get(id)
        if not alert:
            return jsonify({'error': 'Alert not found'}), 404
        
        if request.method == 'GET':
            return jsonify(alert.to_dict()), 200
        
        elif request.method == 'PUT':
            # Update alert
            data = request.get_json()
            if data.get('severity'):
                alert.severity = data['severity']
            if data.get('message'):
                alert.message = data['message']
            if data.get('is_active') is not None:
                alert.is_active = data['is_active']
            if data.get('is_read') is not None:
                alert.is_read = data['is_read']
            
            db.session.commit()
            return jsonify({'message': 'Alert updated', 'alert': alert.to_dict()}), 200
        
        elif request.method == 'DELETE':
            alert.is_active = False
            db.session.commit()
            return jsonify({'message': 'Alert dismissed'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

@app.route('/api/alerts/history', methods=['GET'])
@jwt_required(optional=True)
def get_alerts_history():
    """Get alert history (inactive/dismissed alerts)."""
    try:
        equipment_id = request.args.get('equipment_id')
        query = Alert.query.filter(Alert.is_active == False)
        if equipment_id:
            query = query.filter_by(equipment_id=equipment_id)
        
        alerts = query.order_by(Alert.timestamp.desc()).limit(100).all()
        return jsonify({'alerts': [a.to_dict() for a in alerts], 'count': len(alerts)}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ==================== Export Endpoints ====================

@app.route('/api/export/<data_type>', methods=['GET'])
@jwt_required(optional=True)
def export_data(data_type):
    """Export data in various formats (CSV, JSON)"""
    try:
        import csv
        import io
        from flask import Response
        
        equipment_id = request.args.get('equipment_id')
        start_date = request.args.get('start_date')
        end_date = request.args.get('end_date')
        format_type = request.args.get('format', 'csv').lower()
        
        # Build query based on data type
        if data_type == 'sensors':
            query = SensorReading.query
            if equipment_id:
                query = query.filter_by(equipment_id=equipment_id)
            if start_date:
                query = query.filter(SensorReading.timestamp >= datetime.fromisoformat(start_date))
            if end_date:
                query = query.filter(SensorReading.timestamp <= datetime.fromisoformat(end_date))
            data = query.order_by(SensorReading.timestamp.desc()).limit(10000).all()
            records = [r.to_dict() for r in data]
            
        elif data_type == 'predictions':
            query = Prediction.query
            if equipment_id:
                query = query.filter_by(equipment_id=equipment_id)
            if start_date:
                query = query.filter(Prediction.timestamp >= datetime.fromisoformat(start_date))
            if end_date:
                query = query.filter(Prediction.timestamp <= datetime.fromisoformat(end_date))
            data = query.order_by(Prediction.timestamp.desc()).limit(10000).all()
            records = [r.to_dict() for r in data]
            
        elif data_type == 'maintenance':
            query = MaintenanceTask.query
            if equipment_id:
                query = query.filter_by(equipment_id=equipment_id)
            if start_date:
                query = query.filter(MaintenanceTask.scheduled_date >= datetime.fromisoformat(start_date))
            if end_date:
                query = query.filter(MaintenanceTask.scheduled_date <= datetime.fromisoformat(end_date))
            data = query.order_by(MaintenanceTask.scheduled_date.desc()).limit(10000).all()
            records = [t.to_dict() for t in data]
            
        elif data_type == 'alerts':
            query = Alert.query
            if equipment_id:
                query = query.filter_by(equipment_id=equipment_id)
            if start_date:
                query = query.filter(Alert.timestamp >= datetime.fromisoformat(start_date))
            if end_date:
                query = query.filter(Alert.timestamp <= datetime.fromisoformat(end_date))
            data = query.order_by(Alert.timestamp.desc()).limit(10000).all()
            records = [a.to_dict() for a in data]
            
        else:
            return jsonify({'error': 'Invalid data type'}), 400
        
        if not records:
            return jsonify({'error': 'No data found'}), 404
        
        # Export based on format
        if format_type == 'json':
            return jsonify({'data': records, 'count': len(records)}), 200
        
        elif format_type == 'csv':
            if not records:
                return jsonify({'error': 'No data to export'}), 404
            
            output = io.StringIO()
            writer = csv.DictWriter(output, fieldnames=records[0].keys())
            writer.writeheader()
            writer.writerows(records)
            
            return Response(
                output.getvalue(),
                mimetype='text/csv',
                headers={'Content-Disposition': f'attachment; filename={data_type}_export_{datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")}.csv'}
            )
        
        else:
            return jsonify({'error': 'Invalid format. Use csv or json'}), 400
            
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ==================== Settings Endpoints ====================

@app.route('/api/settings/alert-thresholds', methods=['GET', 'PUT'])
@jwt_required(optional=True)
def alert_thresholds():
    """Get or update alert thresholds"""
    try:
        if request.method == 'GET':
            # Return default thresholds (can be stored in database or config)
            return jsonify({
                'critical_health_threshold': 0.4,
                'warning_health_threshold': 0.7,
                'anomaly_sensitivity': 0.1,
                'rul_warning_threshold': 200,
                'rul_critical_threshold': 100
            }), 200
        else:
            # Update thresholds (store in config or database)
            data = request.get_json()
            # In a real system, save to database or config file
            return jsonify({'message': 'Alert thresholds updated', 'thresholds': data}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/settings/system', methods=['GET', 'PUT'])
@jwt_required(optional=True)
def system_settings():
    """Get or update system settings"""
    try:
        if request.method == 'GET':
            return jsonify({
                'api_base_url': 'http://localhost:5000/api',
                'auto_refresh_interval': 30,
                'default_equipment': None,
                'data_retention_days': 365,
                'max_export_records': 10000
            }), 200
        else:
            data = request.get_json()
            # In a real system, save to database or config file
            return jsonify({'message': 'System settings updated', 'settings': data}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500

# ==================== Health Check ====================

@app.route('/health', methods=['GET', 'OPTIONS'])
@app.route('/api/health', methods=['GET', 'OPTIONS'])
def health_check():
    # Handle preflight OPTIONS request
    if request.method == 'OPTIONS':
        response = jsonify({'status': 'ok'})
        response.headers.add('Access-Control-Allow-Origin', '*')
        response.headers.add('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        response.headers.add('Access-Control-Allow-Methods', 'GET, OPTIONS')
        return response, 200
    
    try:
        from sqlalchemy import text
        db.session.execute(text('SELECT 1'))
        db_status = 'connected'
    except Exception as e:
        print(f"[HEALTH] Database check failed: {e}")
        db_status = 'disconnected'
    
    try:
        models_ready = os.path.exists(os.path.join(Config.MODEL_DIR, 'health_model.pkl'))
    except Exception as e:
        print(f"[HEALTH] Model check failed: {e}")
        models_ready = False
    
    response = jsonify({
        'status': 'healthy',
        'timestamp': datetime.now(timezone.utc).isoformat(),
        'version': '2.0.0',
        'database': db_status,
        'models_ready': models_ready,
        'init': init_progress
    })
    
    # Ensure CORS headers are set
    response.headers.add('Access-Control-Allow-Origin', '*')
    response.headers.add('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    response.headers.add('Access-Control-Allow-Methods', 'GET, OPTIONS')
    
    return response, 200

# ==================== Startup ====================

if __name__ == '__main__':
    os.makedirs(Config.MODEL_DIR, exist_ok=True)
    os.makedirs(Config.DATA_DIR, exist_ok=True)
    
    # Auto-initialize in a separate thread so server starts immediately
    init_thread = threading.Thread(target=auto_initialize, daemon=True)
    init_thread.start()
    
    # Start real-time simulator
    generator_thread = threading.Thread(target=background_data_generator, daemon=True)
    generator_thread.start()
    
    # Auto-open browser
    browser_thread = threading.Thread(target=open_browser, daemon=True)
    browser_thread.start()
    
    print("=" * 60)
    print("  Predictive Maintenance System v2.0")
    print("  Open http://localhost:5000 in your browser")
    print("=" * 60)
    
    app.run(debug=False, host='0.0.0.0', port=5000)
