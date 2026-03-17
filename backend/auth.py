from werkzeug.security import generate_password_hash, check_password_hash
from flask_jwt_extended import create_access_token, create_refresh_token
from models import User, db

def register_user(username, email, password):
    """Register a new user"""
    if User.query.filter_by(username=username).first():
        return None, "Username already exists"
    
    if User.query.filter_by(email=email).first():
        return None, "Email already exists"
    
    user = User(
        username=username,
        email=email,
        password_hash=generate_password_hash(password)
    )
    
    db.session.add(user)
    db.session.commit()
    
    return user, None

def authenticate_user(username, password):
    """Authenticate user and return tokens"""
    user = User.query.filter_by(username=username).first()
    
    if not user or not check_password_hash(user.password_hash, password):
        return None, "Invalid credentials"
    
    if not user.is_active:
        return None, "User account is inactive"
    
    access_token = create_access_token(identity=user.id)
    refresh_token = create_refresh_token(identity=user.id)
    
    return {
        'user': user.to_dict(),
        'access_token': access_token,
        'refresh_token': refresh_token
    }, None
