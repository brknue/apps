// Stand-in for AMD's amdadlx64.dll with two pretend cards, for test/boost.ps1. It is compiled against
// AMD's public ADLX headers, so the function order is AMD's and not ours. The stand-in refuses to
// start again while something from the last session was not released.
#include "ADLX.h"
#include "ISystem.h"
#include "I3DSettings.h"
#include "IDisplays.h"
#include "IDisplaySettings.h"

static adlx_bool lag[2] = {0, 1}, chill[2] = {1, 0}, fsync[2] = {0, 1};
static int refs = 0;
typedef struct { const void* vtbl; int card; } Obj;
#define CARD(p) (((Obj*)(p))->card)

static adlx_long ADLX_STD_CALL release_gpu(IADLXGPU* p) { return --refs; }
static adlx_long ADLX_STD_CALL release_list(IADLXGPUList* p) { return --refs; }
static adlx_long ADLX_STD_CALL release_3d(IADLX3DSettingsServices* p) { return --refs; }
static adlx_long ADLX_STD_CALL release_lag(IADLX3DAntiLag* p) { return --refs; }
static adlx_long ADLX_STD_CALL release_chill(IADLX3DChill* p) { return --refs; }

static ADLX_RESULT ADLX_STD_CALL lag_sup(IADLX3DAntiLag* p, adlx_bool* v) { *v = 1; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL lag_get(IADLX3DAntiLag* p, adlx_bool* v) { *v = lag[CARD(p)]; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL lag_set(IADLX3DAntiLag* p, adlx_bool v) { if (v && chill[CARD(p)]) return ADLX_FAIL; lag[CARD(p)] = v; return ADLX_OK; }
static const IADLX3DAntiLagVtbl lagV = { .Release = release_lag, .IsSupported = lag_sup, .IsEnabled = lag_get, .SetEnabled = lag_set };
static Obj lagO[2] = {{&lagV, 0}, {&lagV, 1}};

static ADLX_RESULT ADLX_STD_CALL chill_sup(IADLX3DChill* p, adlx_bool* v) { *v = CARD(p) == 0; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL chill_get(IADLX3DChill* p, adlx_bool* v) { *v = chill[CARD(p)]; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL chill_set(IADLX3DChill* p, adlx_bool v) { chill[CARD(p)] = v; return ADLX_OK; }
static const IADLX3DChillVtbl chillV = { .Release = release_chill, .IsSupported = chill_sup, .IsEnabled = chill_get, .SetEnabled = chill_set };
static Obj chillO[2] = {{&chillV, 0}, {&chillV, 1}};

static const IADLXGPUVtbl gpuV = { .Release = release_gpu };
static Obj gpuO[2] = {{&gpuV, 0}, {&gpuV, 1}};

static ADLX_RESULT ADLX_STD_CALL get_lag(IADLX3DSettingsServices* p, IADLXGPU* g, IADLX3DAntiLag** o) { refs++; *o = (IADLX3DAntiLag*)&lagO[CARD(g)]; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL get_chill(IADLX3DSettingsServices* p, IADLXGPU* g, IADLX3DChill** o) { refs++; *o = (IADLX3DChill*)&chillO[CARD(g)]; return ADLX_OK; }
static const IADLX3DSettingsServicesVtbl d3V = { .Release = release_3d, .GetAntiLag = get_lag, .GetChill = get_chill };
static Obj d3O = {&d3V, 0};

static adlx_uint ADLX_STD_CALL list_size(IADLXGPUList* p) { return 2; }
static ADLX_RESULT ADLX_STD_CALL list_at(IADLXGPUList* p, const adlx_uint i, IADLXGPU** o) { refs++; *o = (IADLXGPU*)&gpuO[i]; return ADLX_OK; }
static const IADLXGPUListVtbl listV = { .Release = release_list, .Size = list_size, .At_GPUList = list_at };
static Obj listO = {&listV, 0};

static ADLX_RESULT ADLX_STD_CALL sys_gpus(IADLXSystem* p, IADLXGPUList** o) { refs++; *o = (IADLXGPUList*)&listO; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL sys_3d(IADLXSystem* p, IADLX3DSettingsServices** o) { refs++; *o = (IADLX3DSettingsServices*)&d3O; return ADLX_OK; }
static adlx_long ADLX_STD_CALL release_fs(IADLXDisplayFreeSync* p) { return --refs; }
static adlx_long ADLX_STD_CALL release_dsp(IADLXDisplay* p) { return --refs; }
static adlx_long ADLX_STD_CALL release_dsps(IADLXDisplayList* p) { return --refs; }
static adlx_long ADLX_STD_CALL release_ds(IADLXDisplayServices* p) { return --refs; }
static ADLX_RESULT ADLX_STD_CALL fs_sup(IADLXDisplayFreeSync* p, adlx_bool* v) { *v = 1; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL fs_get(IADLXDisplayFreeSync* p, adlx_bool* v) { *v = fsync[CARD(p)]; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL fs_set(IADLXDisplayFreeSync* p, adlx_bool v) { fsync[CARD(p)] = v; return ADLX_OK; }
static const IADLXFreeSyncVtbl fsV = { .Release = release_fs, .IsSupported = fs_sup, .IsEnabled = fs_get, .SetEnabled = fs_set };
static Obj fsO[2] = {{&fsV, 0}, {&fsV, 1}};
static const IADLXDisplayVtbl dspV = { .Release = release_dsp };
static Obj dspO[2] = {{&dspV, 0}, {&dspV, 1}};
static adlx_uint ADLX_STD_CALL dsps_size(IADLXDisplayList* p) { return 2; }
static ADLX_RESULT ADLX_STD_CALL dsps_at(IADLXDisplayList* p, const adlx_uint i, IADLXDisplay** o) { refs++; *o = (IADLXDisplay*)&dspO[i]; return ADLX_OK; }
static const IADLXDisplayListVtbl dspsV = { .Release = release_dsps, .Size = dsps_size, .At_DisplayList = dsps_at };
static Obj dspsO = {&dspsV, 0};
static ADLX_RESULT ADLX_STD_CALL ds_list(IADLXDisplayServices* p, IADLXDisplayList** o) { refs++; *o = (IADLXDisplayList*)&dspsO; return ADLX_OK; }
static ADLX_RESULT ADLX_STD_CALL ds_fs(IADLXDisplayServices* p, IADLXDisplay* d, IADLXDisplayFreeSync** o) { refs++; *o = (IADLXDisplayFreeSync*)&fsO[CARD(d)]; return ADLX_OK; }
static const IADLXDisplayServicesVtbl dsV = { .Release = release_ds, .GetDisplays = ds_list, .GetFreeSync = ds_fs };
static Obj dsO = {&dsV, 0};
static ADLX_RESULT ADLX_STD_CALL sys_ds(IADLXSystem* p, IADLXDisplayServices** o) { refs++; *o = (IADLXDisplayServices*)&dsO; return ADLX_OK; }
static const IADLXSystemVtbl sysV = { .GetGPUs = sys_gpus, .Get3DSettingsServices = sys_3d, .GetDisplaysServices = sys_ds };
static Obj sysO = {&sysV, 0};

__declspec(dllexport) ADLX_RESULT ADLX_CDECL_CALL ADLXQueryFullVersion(adlx_uint64* v) { *v = ADLX_FULL_VERSION; return ADLX_OK; }
__declspec(dllexport) ADLX_RESULT ADLX_CDECL_CALL ADLXInitialize(adlx_uint64 v, IADLXSystem** s) { if (v != ADLX_FULL_VERSION || refs) return ADLX_FAIL; *s = (IADLXSystem*)&sysO; return ADLX_OK; }
__declspec(dllexport) ADLX_RESULT ADLX_CDECL_CALL ADLXTerminate(void) { return ADLX_OK; }
