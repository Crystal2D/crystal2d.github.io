class RPGMovement extends GridAdjusted
{
    #allowDirChange = true;
    #checkedDir = false;
    #moveStart = false;
    #speed = 3;
    #currentSpeed = 0;
    #currentFrameSpeed = 0;
    #animCount = 0;
    #animStateInit = 0;
    #animState = 0;
    #jumpPeak = 0;
    #jumpDuration = 0;
    #jumpTime = 0;
    #targetDir = Vector2.zero;
    #lookDir = Vector2.down;
    #movement = Vector2.zero;
    #pos = Vector2.zero;
    #lastPos = Vector2.zero;
    #jumpTo = Vector2.zero;
    #onJumpEnd = () => { };

    _frameSpeed = 30 * Math.pow(2, 3) / 256;
    _moveDir = Vector2.zero;

    _node = null;
    _sprResolver = null;

    get #jumpHeight ()
    {
        const timePeak = 2 * this.#jumpPeak * (this.#jumpTime / this.#jumpDuration);

        return (Math.pow(this.#jumpPeak, 2) - Math.pow(Math.abs(timePeak - this.#jumpPeak), 2));
    }

    get _shouldMove ()
    {
        return this.updateMovement;
    }

    get lookingAt ()
    {
        return this.#lookDir.Duplicate();
    }

    set lookingAt (value)
    {
        this.LookAt(value);
    }

    get nodePos ()
    {
        return this._node.pos;
    }

    get gridPos ()
    {
        return this._node.gridPos;
    }

    get isJumping ()
    {
        return this.#jumpTime > 0;
    }

    get moveSpeed ()
    {
        return this.#speed;
    }

    set moveSpeed (value)
    {
        if (this.#speed === value) return;

        this.#speed = value;
        this._frameSpeed = 30 * Math.pow(2, value) / 256;
    }

    get isMoving ()
    {
        return this.#moveStart;
    }

    get position ()
    {
        return this.#pos.Duplicate();
    }

    lockLook = false;
    updateMovement = true;
    collision = true;
    charCollision = true;
    animateWalk = true;
    animateIdle = true;
    eventBumpable = false;
    tileSize = new Vector2(0.5, 0.5);
    onMoveStart = new DelegateEvent();
    onStop = new DelegateEvent();
    onStay = new DelegateEvent();
    onJumpStart = new DelegateEvent();
    onTP = new DelegateEvent();
    ignoredCharCollisions = [];

    lastNode = null;
    event = null;

    static FindChar (name, includeInactive, pureName)
    {
        return GameObject.Find(`${pureName ? "" : "char_"}${name}`, includeInactive)?.GetComponent(RPGMovement, includeInactive);
    }

    async Invoke ()
    {
        if (this.event == null) return;

        await EventSystem.Run(this.event);
    }

    #GetMovement ()
    {
        this._moveDir = this.#targetDir;

        this.#movement = Vector2.Scale(this._moveDir, this.tileSize);
    }

    #DirBlocked ()
    {
        const checkedNode = MapGrid.current.NodeOn(Vector2.Add(this.nodePos, this._moveDir));

        if (this._DirCheck(checkedNode)) return true;

        this._node.RemoveOwner(this);
        this.lastNode = this._node;
        this._node = checkedNode;
        this._node.AddOwner(this);

        return false;
    }

    #Move ()
    {
        if (!this.#moveStart) return;

        const nextPos = Vector2.Add(
            this.#pos,
            Vector2.Scale(this._moveDir, Time.deltaTime * this.#currentFrameSpeed)
        );

        if (Vector2.Abs(Vector2.Subtract(nextPos, this.#lastPos)).GreaterEquals(Vector2.Abs(this.#movement)))
        {
            this.#targetDir = Vector2.zero;
            this._moveDir = Vector2.zero;

            this.#pos = Vector2.Add(this.#lastPos, this.#movement);
            this.transform.position = this.#pos;

            this.#moveStart = false;
            this.#allowDirChange = true;

            this._OnStop();
            this.onStop.Invoke();

            return;
        }

        this.lookingAt = this._moveDir;
        
        this.#pos = nextPos;
        this.transform.position = this.#pos;

        this._OnMove();
    }

    Start ()
    {
        this._sprResolver = this.GetComponent(SpriteResolver);

        this.#animStateInit = parseInt(this._sprResolver.label);
        
        const sprDir = this._sprResolver.category;

        if (sprDir === "up") this.#lookDir = Vector2.up;
        else if (sprDir === "left") this.#lookDir = Vector2.left;
        else if (sprDir === "right") this.#lookDir = Vector2.right;
    }

    OnEnable ()
    {
        this.#pos = this.transform.position;

        this._node = MapGrid.current.NodeOnWorld(this.transform.position);
        this._node.AddOwner(this);

        super.OnEnable();
    }

    OnDisable ()
    {
        this._node.RemoveOwner(this);
        this.lastNode = null;
        this._node = null;

        super.OnDisable();
    }

    LateUpdate ()
    {
        if (this.isJumping) return;

        if (this._moveDir.Equals(Vector2.zero))
        {
            this._OnMovementGet();

            this.#GetMovement();

            this.#currentSpeed = this.#speed;
            this.#currentFrameSpeed = this._frameSpeed;

            this.#pos = this.transform.position;
            this.#lastPos = this.#pos;

            this.#checkedDir = false;
        }

        if (this._moveDir.Equals(Vector2.zero) || !this._shouldMove) return;

        if (!this.#checkedDir)
        {
            this.#checkedDir = true;

            if (this.#DirBlocked())
            {
                this.lookingAt = this._moveDir;
                this.#targetDir = Vector2.zero;
                this._moveDir = Vector2.zero;
                this.#pos = this.#lastPos.Duplicate();
                this.transform.position = this.#pos;
                this.#allowDirChange = true;

                return;
            }
        }

        if (!this.#moveStart)
        {
            this.#moveStart = true;
            this.onMoveStart.Invoke();
        }
    }

    Update ()
    {
        if (this.isJumping) this.#UpdateJump();
        else this.#UpdateMove();

        this.#Animate();
    }

    #UpdateJump ()
    {
        this.#jumpTime -= Time.deltaTime;

        const timePeak = 30 * this.#jumpPeak * (this.#jumpTime / this.#jumpDuration);
        this.#pos = new Vector2(
            (this.#pos.x * timePeak + this.#jumpTo.x) / (timePeak + 1),
            (this.#pos.y * timePeak + this.#jumpTo.y) / (timePeak + 1)
        );

        this.transform.position = new Vector2(
            this.#pos.x,
            this.#pos.y + this.#jumpHeight
        );

        if (this.#jumpTime <= 0)
        {
            this.#pos = this.#jumpTo.Duplicate();
            this.transform.position = this.#pos;
            this.#onJumpEnd();
        }
    }

    #UpdateMove ()
    {
        if (!this._moveDir.Equals(Vector2.zero))
        {
            if (this._shouldMove) this.#Move();
        }
        else
        {
            this._OnStay();
            this.onStay.Invoke();
        }
    }

    #Animate ()
    {
        if (this.animateWalk && this.#moveStart) this.#animCount += 1.5 * Time.deltaTime * 60;
        else if (this.animateIdle || this.#animState !== this.#animStateInit) this.#animCount += Time.deltaTime * 60;

        const duration = (9 - this.#currentSpeed) * 3;

        if (this.#animCount >= duration)
        {
            this.#animState = +(this.#animState === 0);
            this._sprResolver.label = `${this.#animState}`;

            this.#animCount = 0;
        }
    }

    _DirCheck (node, tped)
    {
        if (node.collider === 3) return true;
        if (node.collider === 1 || (node.collider === 2 && this.charCollision)) return this.collision;

        const char = node.GetOwnerOfType(RPGMovement);
        if (char != null && char !== this && char.gameObject.activeInHierarchy && !this.ignoredCharCollisions.includes(char)) return this.charCollision && char.charCollision && this.collision && char.collision;

        return false;
    }

    _OnMovementGet () { }

    _OnMove () { }

    _OnStop () { }

    _OnStay () { }

    async MoveTowards (dir)
    {
        if (!this.#allowDirChange || dir.Equals(Vector2.zero)) return;

        if (Math.abs(dir.x) > Math.abs(dir.y)) dir.y = 0;
        else dir.x = 0;

        this.#allowDirChange = false;

        this.#targetDir = Vector2.Clamp(dir, Vector2.Scale(Vector2.one, -1), Vector2.one);

        let moved = false;
        const startCall = () => {
            this.onMoveStart.Remove(startCall);
            moved = true;
        };
        this.onMoveStart.Add(startCall);

        await CrystalEngine.Wait(() => this.#allowDirChange);

        return moved;
    }

    async LookAtTemp (dir)
    {
        if (this.lockLook) return;

        let angle = Math.atan2(dir.y, dir.x) / Math.PI * 180;
        if (angle < 0) angle += 360;

        await CrystalEngine.Wait(() => this._sprResolver != null);

        if (angle >= 45 && angle < 135) this._sprResolver.category = "up";
        else if (angle >= 135 && angle < 225) this._sprResolver.category = "left";
        else if (angle >= 225 && angle < 315) this._sprResolver.category = "down";
        else this._sprResolver.category = "right";
    }

    LookAt (dir)
    {
        if (this.lockLook) return;

        dir = dir.normalized;

        if (this.#lookDir.Equals(dir)) return;

        this.#lookDir = dir;

        this.LookAtTemp(dir)
    }

    LookAway (dir)
    {
        this.LookAt(Vector2.Scale(dir, new Vector2(-1, -1)));
    }

    LookAwayTemp (dir)
    {
        this.LookAtTemp(Vector2.Scale(dir, new Vector2(-1, -1)));
    }

    LookAtChar (char)
    {
        this.LookAt(Vector2.Subtract(char.gridPos, this.gridPos));
    }

    LookAwayChar (char)
    {
        this.LookAt(Vector2.Subtract(this.gridPos, char.gridPos));
    }

    LookAtCharTemp (char)
    {
        this.LookAtTemp(Vector2.Subtract(char.gridPos, this.gridPos));
    }

    LookAwayCharTemp (char)
    {
        this.LookAtTemp(Vector2.Subtract(this.gridPos, char.gridPos));
    }

    LookAtPlayer ()
    {
        this.LookAtChar(Player.instance);
    }

    LookAwayPlayer ()
    {
        this.LookAwayChar(Player.instance);
    }

    LookAtPlayerTemp ()
    {
        this.LookAtCharTemp(Player.instance);
    }

    LookAwayPlayerTemp ()
    {
        this.LookAwayCharTemp(Player.instance);
    }

    Unlook ()
    {
        this.LookAtTemp(this.#lookDir);
    }

    TP (pos)
    {
        const targetNode = MapGrid.current.NodeOnGrid(pos);

        if (this._DirCheck(targetNode, true)) return;

        this.#allowDirChange = true;
        this.#targetDir = Vector2.zero;

        if (this._node != null) this._node.RemoveOwner(this);
        
        this.lastNode = this._node;
        this._node = targetNode;
        this._node.AddOwner(this);

        this.#pos = Vector2.Add(MapGrid.current.CellToWorld(pos), new Vector2(0, 0.3125));
        this.transform.position = this.#pos;

        this.onTP.Invoke();
    }

    async Jump (by = Vector2.zero)
    {
        if (this.#jumpTime > 0 || !this._moveDir.Equals(Vector2.zero)) return;

        const targetNode = MapGrid.current.NodeOn(Vector2.Add(this.nodePos, by));

        if (this._DirCheck(targetNode)) return;

        this.ResetAnimation();

        if (!by.Equals(Vector2.zero))
        {
            this.LookAt(by);

            this._node.RemoveOwner(this);
            this.lastNode = this._node;
            this._node = targetNode;
            this._node.AddOwner(this);
        }

        this.onJumpStart.Invoke();

        this.#jumpTo = Vector2.Add(MapGrid.current.CellToWorld(targetNode.gridPos), new Vector2(0, 0.3125));

        this.#jumpPeak = (10 + by.magnitude - this.#speed / 60) * 0.05;
        this.#jumpDuration = ((10 + by.magnitude - this.#speed) / 60) * 2;
        this.#jumpTime = this.#jumpDuration;

        const lastLockLook = this.lockLook;
        this.lockLook = true;

        await new Promise(resolve => this.#onJumpEnd = resolve);

        this.lockLook = lastLockLook;
    }

    async JumpTo (pos)
    {
        await this.Jump(Vector2.Subtract(pos, this.gridPos));
    }

    async MoveToChar (char)
    {
        const deltaX = char.gridPos.x - this.gridPos.x;
        const deltaY = char.gridPos.y - this.gridPos.y;

        if (Math.abs(deltaX) > Math.abs(deltaY))
        {
            const moved = await this.MoveTowards(new Vector2(deltaX, 0));
            if (!moved && deltaY !== 0) await this.MoveTowards(new Vector2(0, deltaY));
        }
        else if (deltaY !== 0)
        {
            const moved = await this.MoveTowards(new Vector2(0, deltaY));
            if (!moved && deltaX !== 0) await this.MoveTowards(new Vector2(deltaX, 0));
        }
    }

    async MoveAwayChar (char)
    {
        const deltaX = this.gridPos.x - char.gridPos.x;
        const deltaY = this.gridPos.y - char.gridPos.y;

        if (Math.abs(deltaX) > Math.abs(deltaY))
        {
            const moved = await this.MoveTowards(new Vector2(deltaX, 0));
            if (!moved && deltaY !== 0) await this.MoveTowards(new Vector2(0, deltaY));
        }
        else if (deltaY !== 0)
        {
            const moved = await this.MoveTowards(new Vector2(0, deltaY));
            if (!moved && deltaX !== 0) await this.MoveTowards(new Vector2(deltaX, 0));
        }
    }

    ResetAnimation ()
    {
        this.#animCount = 0;
        this.#animState = 0;
        this._sprResolver.label = "0";
    }

    async StepBack ()
    {
        return this.MoveTowards(Vector2.Scale(this.#lookDir, -1));
    }

    async ClearInstructions ()
    {
        this.#targetDir = Vector2.zero;
        this._moveDir = Vector2.zero;
        this.#moveStart = false;
        this.#allowDirChange = true;

        this.#jumpTime = 0;

        this.#pos = this.#lastPos;
        this.transform.position = this.#pos;

        this.#animCount = 0;
        this.#animState = this.#animStateInit;

        await CrystalEngine.Wait(() => this._sprResolver != null);
        this._sprResolver.label = `${this.#animState}`;
    }
}