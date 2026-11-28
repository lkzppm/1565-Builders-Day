"use client";

import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { toast } from "@ui-sdk/react/toast";
import { Button, buttonClass } from "@/components/ui/button";
import { CopyIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";

const deploy = () => new Promise((resolve) => setTimeout(resolve, 1800));

export function OverlaysDemo() {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="card flex flex-col gap-4 p-6">
        <span className="demo-label">Dialog, popover, menu</span>
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger className={buttonClass({ variant: "primary" })}>
              Invite teammate
            </DialogTrigger>
            <DialogBackdrop />
            <DialogContent>
              <DialogTitle>Invite a teammate</DialogTitle>
              <DialogDescription>
                They can push to the repo and see every preview deploy.
              </DialogDescription>
              <Field>
                <FieldLabel>Email</FieldLabel>
                <Input type="email" placeholder="grace@example.com" />
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <DialogClose className={buttonClass({ variant: "ghost" })}>Cancel</DialogClose>
                <DialogClose
                  className={buttonClass({ variant: "primary" })}
                  onClick={() => toast.success("Invite sent")}
                >
                  Send invite
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>

          <Popover>
            <PopoverTrigger className={buttonClass({ variant: "secondary" })}>Share</PopoverTrigger>
            <PopoverContent sideOffset={10}>
              <PopoverTitle className="font-semibold">Share the demo</PopoverTitle>
              <PopoverDescription className="text-muted text-sm">
                Anyone with the link can watch it.
              </PopoverDescription>
              <div className="flex gap-2">
                <Input
                  aria-label="Demo link"
                  readOnly
                  defaultValue="https://demo.example.com/night-owls"
                />
                <Button
                  variant="secondary"
                  iconOnly
                  aria-label="Copy link"
                  onClick={() => toast("Link copied")}
                >
                  <CopyIcon />
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <Menu onAction={(value) => toast(`${value}`)}>
            <MenuTrigger className={buttonClass({ variant: "ghost" })}>Project actions</MenuTrigger>
            <MenuContent sideOffset={8}>
              <MenuItem value="Renamed">
                <PencilIcon /> Rename
              </MenuItem>
              <MenuItem value="Duplicated">
                <PlusIcon /> Duplicate
              </MenuItem>
              <MenuItem value="Link copied">
                <CopyIcon /> Copy link
              </MenuItem>
              <MenuSeparator />
              <MenuItem value="Deleted" data-variant="danger">
                <TrashIcon /> Delete
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
        <p className="text-muted text-sm">
          Popups grow out of their trigger; the dialog scales from its middle over a blurred
          backdrop.
        </p>
      </div>

      <div className="card flex flex-col gap-4 p-6">
        <span className="demo-label">Toasts</span>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="secondary"
            onClick={() => toast("Event created", { description: "Saturday, 10:00" })}
          >
            Default
          </Button>
          <Button variant="secondary" onClick={() => toast.success("Changes saved")}>
            Success
          </Button>
          <Button variant="secondary" onClick={() => toast.error("Couldn't reach the API")}>
            Error
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast.promise(deploy, {
                loading: "Deploying…",
                success: "Deployed to preview",
                error: "Deploy failed",
              })
            }
          >
            Promise
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast("Message archived", {
                action: { label: "Undo", onAction: () => toast("Restored") },
              })
            }
          >
            With action
          </Button>
        </div>
        <p className="text-muted text-sm">
          They stack at the bottom, fan out on hover, and swipe away. Fire a few in a row.
        </p>
      </div>
    </div>
  );
}
