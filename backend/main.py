import os
import secrets
import hashlib
from datetime import datetime, timezone
from typing import Generator

from fastapi import FastAPI, Depends, HTTPException, WebSocket, WebSocketDisconnect, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import create_engine, String, Text, DateTime, ForeignKey, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker, Session
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./nightchat.db")
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
SECRET = os.getenv("APP_SECRET", "")
if len(SECRET) < 32:
    # Development fallback only. Set APP_SECRET to a random secret before deployment.
    SECRET = "DEV-ONLY-" + hashlib.sha256(b"nightchat-local-development-key").hexdigest()
serializer = URLSafeTimedSerializer(SECRET, salt="nightchat-session-v1")

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    username: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class Message(Base):
    __tablename__ = "messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    recipient_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True)

Base.metadata.create_all(engine)
app = FastAPI(title="NIGHTCHAT API", version="0.1.0")
origins = [x.strip() for x in os.getenv("CORS_ORIGINS", "*").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

def db_session() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def password_digest(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310_000)
    return salt.hex() + ":" + digest.hex()

def verify_password(password: str, stored: str) -> bool:
    try:
        salt_hex, digest_hex = stored.split(":", 1)
        actual = password_digest(password, bytes.fromhex(salt_hex)).split(":", 1)[1]
        return secrets.compare_digest(actual, digest_hex)
    except (ValueError, TypeError):
        return False

def issue_token(user_id: int) -> str:
    return serializer.dumps({"uid": user_id})

def current_user(authorization: str | None = Header(default=None), db: Session = Depends(db_session)) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Authentication required")
    try:
        data = serializer.loads(authorization[7:], max_age=60 * 60 * 24 * 30)
        user = db.get(User, int(data["uid"]))
    except (BadSignature, SignatureExpired, ValueError, KeyError, TypeError):
        raise HTTPException(401, "Invalid or expired session")
    if not user:
        raise HTTPException(401, "Account not found")
    return user

class RegisterIn(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(min_length=10, max_length=128)

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class MessageIn(BaseModel):
    recipient_username: str = Field(min_length=3, max_length=32)
    body: str = Field(min_length=1, max_length=4000)

@app.get("/health")
def health():
    return {"status": "ok", "service": "nightchat-api"}

@app.post("/auth/register")
def register(payload: RegisterIn, db: Session = Depends(db_session)):
    email = payload.email.lower()
    username = payload.username
    if db.scalar(select(User).where((User.email == email) | (User.username == username))):
        raise HTTPException(409, "Email or username already registered")
    user = User(email=email, username=username, password_hash=password_digest(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"access_token": issue_token(user.id), "token_type": "bearer", "user": {"id": user.id, "username": user.username}}

@app.post("/auth/login")
def login(payload: LoginIn, db: Session = Depends(db_session)):
    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "Incorrect email or password")
    return {"access_token": issue_token(user.id), "token_type": "bearer", "user": {"id": user.id, "username": user.username}}

@app.get("/me")
def me(user: User = Depends(current_user)):
    return {"id": user.id, "username": user.username, "email": user.email}

@app.get("/users/search")
def search_users(q: str, user: User = Depends(current_user), db: Session = Depends(db_session)):
    if len(q.strip()) < 2:
        raise HTTPException(400, "Search query must contain at least 2 characters")
    rows = db.scalars(select(User).where(User.username.ilike(f"%{q.strip()}%"), User.id != user.id).limit(20)).all()
    return [{"username": row.username} for row in rows]

@app.post("/messages")
def send_message(payload: MessageIn, user: User = Depends(current_user), db: Session = Depends(db_session)):
    recipient = db.scalar(select(User).where(User.username == payload.recipient_username))
    if not recipient:
        raise HTTPException(404, "Recipient not found")
    message = Message(sender_id=user.id, recipient_id=recipient.id, body=payload.body)
    db.add(message)
    db.commit()
    db.refresh(message)
    return {"id": message.id, "from": user.username, "to": recipient.username, "body": message.body, "created_at": message.created_at.isoformat()}

@app.get("/messages/{username}")
def get_messages(username: str, user: User = Depends(current_user), db: Session = Depends(db_session)):
    other = db.scalar(select(User).where(User.username == username))
    if not other:
        raise HTTPException(404, "User not found")
    rows = db.scalars(select(Message).where(
        ((Message.sender_id == user.id) & (Message.recipient_id == other.id)) |
        ((Message.sender_id == other.id) & (Message.recipient_id == user.id))
    ).order_by(Message.created_at.desc()).limit(200)).all()
    return [{"id": m.id, "from": user.username if m.sender_id == user.id else other.username,
             "body": m.body, "created_at": m.created_at.isoformat()} for m in reversed(rows)]

@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, token: str):
    try:
        data = serializer.loads(token, max_age=60 * 60 * 24 * 30)
        user_id = int(data["uid"])
    except Exception:
        await ws.close(code=1008)
        return
    await ws.accept()
    await ws.send_json({"type": "connected", "user_id": user_id})
    try:
        while True:
            # Realtime delivery/presence fan-out will be added with Redis in the next iteration.
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
