import sys
import os
import json
import unittest
from datetime import datetime, timedelta

# Add parent directory to path to import app
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend.app import app, db
from backend.models import SensorReading, Prediction, ModelMetrics

class BackendVerificationTest(unittest.TestCase):
    def setUp(self):
        self.app = app
        self.app.config['TESTING'] = True
        self.app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///:memory:' # Use in-memory DB for testing
        self.client = self.app.test_client()
        
        with self.app.app_context():
            db.create_all()

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    def test_health_check(self):
        # Assuming there might be a health check, but maybe not defined in the snippet I saw.
        # Let's test the root index instead
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)

    def test_add_and_get_sensors(self):
        # 1. Add a sensor reading
        payload = {
            'equipment_id': 'TEST-EQ-001',
            'temperature': 65.5,
            'vibration': 0.45,
            'pressure': 32.1,
            'humidity': 45.0,
            'rpm': 1500,
            'timestamp': datetime.utcnow().isoformat()
        }
        response = self.client.post('/api/sensors', 
                                    data=json.dumps(payload),
                                    content_type='application/json')
        self.assertEqual(response.status_code, 201)
        
        # 2. Get sensor readings
        response = self.client.get('/api/sensors?equipment_id=TEST-EQ-001')
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        self.assertEqual(len(data['data']), 1)
        self.assertEqual(data['data'][0]['equipment_id'], 'TEST-EQ-001')

    def test_prediction_flow(self):
        # 1. Add data first
        payload = {
            'equipment_id': 'TEST-EQ-002',
            'temperature': 85.5, # High temp
            'vibration': 0.85,   # High vib
            'pressure': 40.1,
            'humidity': 45.0,
            'rpm': 1500,
            'timestamp': datetime.utcnow().isoformat()
        }
        self.client.post('/api/sensors', 
                        data=json.dumps(payload),
                        content_type='application/json')

        # 2. Trigger prediction
        # We need to ensure models are "trained" or mocked. 
        # The app might try to load models. If they don't exist, it might fail or return default.
        # Let's see what happens.
        
        # Mocking the pipeline might be needed if models aren't trained.
        # But let's try to run it 'raw' to see if it handles missing models gracefully (or if we can train them quickly).
        
        # Trigger training first (using demo mode logic if available or just raw)
        # The /api/models/train endpoint exists
        train_payload = {'model_type': 'all', 'realistic': False} # Use simple data
        response = self.client.post('/api/models/train',
                                   data=json.dumps(train_payload),
                                   content_type='application/json')
        
        # If training fails (e.g. strict dependency), we might skip. 
        # But we expect 200 or 500.
        if response.status_code == 200:
            print("Training successful (or mocked)")
        else:
            print(f"Training failed: {response.data}")

        # Now predict
        pred_payload = {'equipment_id': 'TEST-EQ-002'}
        response = self.client.post('/api/predict',
                                   data=json.dumps(pred_payload),
                                   content_type='application/json')
        
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.data)
        self.assertIn('health_scores', data)
        self.assertIn('rul', data)

if __name__ == '__main__':
    unittest.main()
