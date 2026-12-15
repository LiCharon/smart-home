import asyncio


async def execute(fault):
    """Timeout means no change was applied, followed by a delayed snapshot."""
    await asyncio.sleep(0.16 if fault != 'timeout' else 2)
    return {'normal':('success','设备确认'), 'offline':('failed','设备离线'),
            'reject':('failed','设备拒绝'), 'timeout':('timeout','超时，等待状态同步')}[fault]
