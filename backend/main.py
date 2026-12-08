from contextlib import asynccontextmanager

from fastapi import FastAPI

from .access import access_lifespan, router as access_router
from .buildings import buildings_lifespan, router as buildings_router
from .chirps import chirps_lifespan, router as chirps_router
from .economy import economy_lifespan, router as economy_router
from .expansion import expansion_lifespan, router as expansion_router
from .geography import geography_lifespan, router as geography_router
from .growth import growth_lifespan, router as growth_router
from .health_facilities import health_facilities_lifespan, router as health_facilities_router
from .maritime import maritime_lifespan, router as maritime_router
from .nightlights import nightlights_lifespan, router as nightlights_router
from .population_raster import router as population_raster_router
from .schools import router as schools_router, schools_lifespan
from .school_access_pilot import router as school_access_pilot_router
from .school_access_pilot import health_router as health_access_pilot_router
from .wa_mvp import router as wa_mvp_router, wa_mvp_lifespan
from .water_agriculture import router as water_agriculture_router, water_agriculture_lifespan
from .water_needs import router as water_needs_router, water_needs_lifespan


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with (
        geography_lifespan(app),
        health_facilities_lifespan(app),
        schools_lifespan(app),
        access_lifespan(app),
        expansion_lifespan(app),
        buildings_lifespan(app),
        growth_lifespan(app),
        water_agriculture_lifespan(app),
        water_needs_lifespan(app),
        maritime_lifespan(app),
        nightlights_lifespan(app),
        chirps_lifespan(app),
        wa_mvp_lifespan(app),
        economy_lifespan(app),
    ):
        yield


app = FastAPI(title="TERRAPULSE AI", lifespan=lifespan)
app.include_router(geography_router)
app.include_router(health_facilities_router)
app.include_router(schools_router)
app.include_router(school_access_pilot_router)
app.include_router(health_access_pilot_router)
app.include_router(access_router)
app.include_router(expansion_router)
app.include_router(buildings_router)
app.include_router(growth_router)
app.include_router(water_agriculture_router)
app.include_router(water_needs_router)
app.include_router(maritime_router)
app.include_router(nightlights_router)
app.include_router(chirps_router)
app.include_router(wa_mvp_router)
app.include_router(population_raster_router)
app.include_router(economy_router)


@app.get("/api/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}
