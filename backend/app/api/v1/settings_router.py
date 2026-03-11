from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.schemas.schemas import SettingsUpdate, SettingsAll
from app.services import conversation as svc

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("", response_model=SettingsAll)
async def get_settings(db: AsyncSession = Depends(get_db)):
    s = await svc.get_settings(db)
    return SettingsAll(
        global_system_prompt=s.get("global_system_prompt", ""),
        default_model_id=s.get("default_model_id", ""),
    )


@router.patch("", response_model=SettingsAll)
async def update_settings(data: SettingsUpdate, db: AsyncSession = Depends(get_db)):
    s = await svc.update_settings(db, data)
    return SettingsAll(
        global_system_prompt=s.get("global_system_prompt", ""),
        default_model_id=s.get("default_model_id", ""),
    )
