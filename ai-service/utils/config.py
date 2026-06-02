from pydantic_settings import BaseSettings
from functools import lru_cache


class Settings(BaseSettings):
    PORT: int = 8000
    GEMINI_API_KEY: str = ""
    LLM_MODEL: str = "models/gemini-2.5-flash"
    REPO_CLONE_DIR: str = "./cloned_repos"
    UPLOAD_DIR: str = "./uploads"

    class Config:
        env_file = ".env"
        extra = "ignore"


@lru_cache()
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
